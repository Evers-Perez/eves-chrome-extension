import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { runChat } from '../../../src/agent/chat.ts';
import { mentionsSkills } from '../../../src/agent/skills.ts';
import type { BackgroundEvent } from '../../../src/agent/protocol.ts';
import { listSkills, saveSkill, type Skill } from '../../../src/storage/skills.ts';
import { saveFile } from '../../../src/storage/files.ts';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import { DEFAULT_SETTINGS, mergeSettings, type Settings } from '../../../src/storage/settings.ts';
import { startMockLlmServer, type MockLlmServer } from '../../mock-llm/server.ts';

describe('runChat', () => {
  let server: MockLlmServer;
  let settings: Settings;

  beforeEach(async () => {
    fakeBrowser.reset();
    server = await startMockLlmServer();
    settings = mergeSettings({
      server: { baseUrl: server.url, model: 'mock-text' },
      maxTokens: 777,
      chatReasoningEffort: 'low',
    });
  });

  afterEach(async () => {
    await server.close();
  });

  async function run(s: Settings, signal = new AbortController().signal) {
    const events: BackgroundEvent[] = [];
    await runChat({
      id: 'r1',
      messages: [{ role: 'user', content: 'Hi' }],
      settings: s,
      signal,
      emit: (e) => events.push(e),
    });
    return events;
  }

  it('streams the reply and sends the system prompt, cap and effort', async () => {
    server.enqueue({ reasoning: 'hmm', content: 'Hello!' });
    const events = await run(settings);
    const text = events
      .filter((e) => e.type === 'chat.content')
      .map((e) => e.text)
      .join('');
    expect(text).toBe('Hello!');
    expect(events.some((e) => e.type === 'chat.reasoning')).toBe(true);
    expect(events.at(-1)).toMatchObject({ type: 'chat.done', id: 'r1', finishReason: 'stop' });

    const body = server.requests[0]?.body as {
      messages: { role: string }[];
      max_tokens: number;
      reasoning_effort: string;
    };
    expect(body.messages.map((m) => m.role)).toEqual(['system', 'user']);
    expect(body.max_tokens).toBe(777);
    expect(body.reasoning_effort).toBe('low');
  });

  it('leaves the effort to the server by default', async () => {
    await run({ ...settings, chatReasoningEffort: 'default' });
    expect(server.requests[0]?.body).not.toHaveProperty('reasoning_effort');
  });

  it('reports a missing configuration without calling the server', async () => {
    const events = await run(DEFAULT_SETTINGS);
    expect(events).toEqual([
      expect.objectContaining({ type: 'chat.error', kind: 'not_configured' }),
    ]);
    expect(server.requests).toHaveLength(0);
  });

  it('reports server errors as events', async () => {
    server.enqueue({ error: { status: 500, body: 'boom' } });
    const events = await run(settings);
    expect(events).toEqual([
      expect.objectContaining({
        type: 'chat.error',
        kind: 'server',
        message: expect.stringContaining('boom') as string,
      }),
    ]);
  });

  it('puts a bare exception in parentheses after what to do', async () => {
    const events: BackgroundEvent[] = [];
    await runChat({
      id: 'r1',
      messages: [{ role: 'user', content: 'Hi' }],
      settings,
      signal: new AbortController().signal,
      emit: (e) => events.push(e),
      complete: () => Promise.reject(new TypeError('network error')),
    });
    expect(events).toEqual([
      {
        type: 'chat.error',
        id: 'r1',
        kind: 'unknown',
        message: "Eves couldn't finish the reply. Try again. (network error)",
      },
    ]);
  });

  describe('with skills', () => {
    const skill = (name: string, extra: Partial<Skill> = {}): Skill => ({
      id: name,
      name,
      description: `About ${name}`,
      instructions: `Instructions for ${name}.`,
      manualOnly: false,
      files: [],
      enabled: true,
      createdAt: 0,
      updatedAt: 0,
      ...extra,
    });

    async function runWith(skills: Skill[], options: { tools?: boolean; invoked?: string[] } = {}) {
      const events: BackgroundEvent[] = [];
      await runChat({
        id: 'r1',
        messages: [{ role: 'user', content: 'Write to my landlord' }],
        settings,
        signal: new AbortController().signal,
        emit: (e) => events.push(e),
        skills,
        ...(options.invoked ? { invoked: options.invoked } : {}),
        getCapabilities: () =>
          Promise.resolve({ vision: false, tools: options.tools ?? true, thinking: false }),
      });
      return events;
    }

    interface Body {
      messages: { role: string; content: string | null }[];
      tools?: { function: { name: string } }[];
    }
    const body = (i: number) => server.requests[i]?.body as Body;

    it('lists pickable skills and lets the model load one before answering', async () => {
      server.enqueue(
        {
          content: 'Let me check.',
          toolCalls: [{ name: 'load_skill', arguments: { name: 'tone' } }],
        },
        { content: 'Dear landlord,' },
      );
      const events = await runWith([skill('tone'), skill('secret', { manualOnly: true })]);

      const system = body(0).messages[0]?.content ?? '';
      expect(system).toContain('- tone: About tone');
      expect(system).not.toContain('secret');
      expect(body(0).tools?.map((t) => t.function.name)).toEqual(['load_skill']);
      expect(events).toContainEqual({ type: 'chat.used', id: 'r1', kind: 'skill', name: 'tone' });
      expect(events).toContainEqual({ type: 'agent.reset_content', id: 'r1' });
      expect(events.at(-1)).toMatchObject({ type: 'chat.done' });
      const toolMessage = body(1).messages.find((m) => m.role === 'tool');
      expect(toolMessage?.content).toBe('<skill name="tone">\nInstructions for tone.\n</skill>');
    });

    it('describes the tool in the prompt for models without tool calling', async () => {
      server.enqueue(
        { content: '<tool_call>{"name": "load_skill", "arguments": {"name": "tone"}}</tool_call>' },
        { content: 'Dear landlord,' },
      );
      const events = await runWith([skill('tone')], { tools: false });
      expect(body(0).tools).toBeUndefined();
      expect(body(0).messages[0]?.content).toContain('<tool_call>');
      expect(body(1).messages.at(-1)?.content).toContain(
        '<tool_result name="load_skill">\n<skill name="tone">',
      );
      expect(events).toContainEqual(expect.objectContaining({ type: 'chat.used', name: 'tone' }));
    });

    it('offers the tool for the files of a skill the user chose, without listing it', async () => {
      server.enqueue({ content: 'Done.' });
      const manual = skill('rates', {
        manualOnly: true,
        files: [{ path: 'rates.csv', content: 'a,1' }],
      });
      await runWith([manual], { invoked: ['rates'] });
      expect(body(0).tools?.map((t) => t.function.name)).toEqual(['load_skill']);
      expect(body(0).messages[0]?.content).not.toContain('rates');
    });

    it('lets the model read a pinned file and marks it as used', async () => {
      const saved = await saveFile({
        id: 'f',
        name: 'lease.txt',
        mimeType: 'text/plain',
        size: 18,
        kind: 'text',
        text: 'Rent is due on 1st',
        data: btoa('Rent is due on 1st'),
      });
      server.enqueue(
        { toolCalls: [{ name: 'read_saved_file', arguments: { name: 'lease.txt' } }] },
        { content: 'On the 1st.' },
      );
      const events: BackgroundEvent[] = [];
      await runChat({
        id: 'r1',
        messages: [{ role: 'user', content: 'When is rent due?' }],
        settings,
        signal: new AbortController().signal,
        emit: (e) => events.push(e),
        pinnedFiles: [{ ...saved, pinned: true, description: 'My lease' }],
        getCapabilities: () => Promise.resolve({ vision: false, tools: true, thinking: false }),
      });
      expect(body(0).messages[0]?.content).toContain('- lease.txt (18 B): My lease');
      expect(body(0).tools?.map((t) => t.function.name)).toEqual(['read_saved_file']);
      expect(events).toContainEqual({
        type: 'chat.used',
        id: 'r1',
        kind: 'file',
        name: 'lease.txt',
      });
      expect(body(1).messages.find((m) => m.role === 'tool')?.content).toContain(
        'Rent is due on 1st',
      );
    });

    it('stays plain chat when no skill can be picked', async () => {
      server.enqueue({ content: 'Hi.' });
      await runWith([skill('quiet', { manualOnly: true })]);
      expect(body(0).tools).toBeUndefined();
      expect(body(0).messages[0]?.content).not.toContain('Skills');
    });

    it('saves a skill the user asks for, as one they run with /name', async () => {
      server.enqueue(
        {
          toolCalls: [
            {
              name: 'save_skill',
              arguments: {
                name: 'Polite Reply',
                description: 'Reply politely to an email',
                instructions: 'Be polite.',
              },
            },
          ],
        },
        { content: 'Saved. Type /polite-reply to use it.' },
      );
      const events: BackgroundEvent[] = [];
      await runChat({
        id: 'r1',
        messages: [{ role: 'user', content: 'Create a skill for polite replies' }],
        settings,
        signal: new AbortController().signal,
        emit: (e) => events.push(e),
        offerSave: true,
        getCapabilities: () => Promise.resolve({ vision: false, tools: true, thinking: false }),
      });
      expect(body(0).tools?.map((t) => t.function.name)).toEqual(['save_skill']);
      expect(events).toContainEqual({
        type: 'chat.used',
        id: 'r1',
        kind: 'saved-skill',
        name: 'polite-reply',
      });
      expect(await listSkills()).toEqual([
        expect.objectContaining({
          name: 'polite-reply',
          description: 'Reply politely to an email',
          instructions: 'Be polite.',
          manualOnly: true,
          enabled: true,
        }),
      ]);
      expect(body(1).messages.find((m) => m.role === 'tool')?.content).toContain(
        'Saved the skill /polite-reply',
      );
    });

    it('offers save_skill only when the user wrote about skills', async () => {
      expect(mentionsSkills(['Create a skill for replies'])).toBe(true);
      expect(mentionsSkills(['hi', 'Save that as one of my Skills'])).toBe(true);
      expect(mentionsSkills(['What are my skillet options?', 'Write to my landlord'])).toBe(false);
      server.enqueue({ content: 'Hi.' });
      await runWith([]);
      expect(body(0).tools).toBeUndefined();
    });

    it('does not replace a skill that already has the name', async () => {
      await saveSkill({
        name: 'tone',
        description: 'Mine',
        instructions: 'Keep me.',
        manualOnly: true,
      });
      server.enqueue(
        {
          toolCalls: [
            {
              name: 'save_skill',
              arguments: { name: 'tone', description: 'New', instructions: 'Replace.' },
            },
          ],
        },
        { content: 'That name is taken.' },
      );
      const events: BackgroundEvent[] = [];
      await runChat({
        id: 'r1',
        messages: [{ role: 'user', content: 'Make me a tone skill' }],
        settings,
        signal: new AbortController().signal,
        emit: (e) => events.push(e),
        offerSave: true,
        getCapabilities: () => Promise.resolve({ vision: false, tools: true, thinking: false }),
      });
      expect(body(1).messages.find((m) => m.role === 'tool')?.content).toBe(
        'Error: There is already a skill named /tone.',
      );
      expect(events.some((e) => e.type === 'chat.used')).toBe(false);
      expect((await listSkills()).map((s) => s.instructions)).toEqual(['Keep me.']);
    });

    it('stops offering tools after a few rounds so the model answers', async () => {
      const load = { toolCalls: [{ name: 'load_skill', arguments: { name: 'nope' } }] };
      server.enqueue(load, load, load, { content: 'Fine, an answer.' });
      const events = await runWith([skill('tone')]);
      expect(server.requests).toHaveLength(4);
      expect(body(3).tools).toBeUndefined();
      expect(body(1).messages.find((m) => m.role === 'tool')?.content).toMatch(
        /^Error: There is no skill named "nope"/,
      );
      expect(events.at(-1)).toMatchObject({ type: 'chat.done' });
    });
  });
});

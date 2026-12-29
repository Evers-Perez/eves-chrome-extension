import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  applyToTurn,
  startAssistantTurn,
  type AssistantTurn,
} from '../../../src/agent/conversation.ts';
import { runAgent, type AgentDeps } from '../../../src/agent/loop.ts';
import { agentSystemPrompt } from '../../../src/agent/prompts.ts';
import type { BackgroundEvent } from '../../../src/agent/protocol.ts';
import { textToolsPrompt } from '../../../src/agent/text-tools.ts';
import {
  ProviderError,
  type ChatMessage,
  type Completion,
  type ToolCall,
} from '../../../src/providers/types.ts';
import { DEFAULT_SETTINGS } from '../../../src/storage/settings.ts';
import { defineTool, ToolError, type Tool, type ToolContext } from '../../../src/tools/types.ts';
import { startMockLlmServer, type MockLlmServer } from '../../mock-llm/server.ts';

const calls: { name: string; args: unknown }[] = [];

const lookup = defineTool<{ word: string }>({
  name: 'lookup',
  description: 'Look up a word.',
  parameters: { type: 'object', properties: { word: { type: 'string' } } },
  readOnly: true,
  run(args) {
    calls.push({ name: 'lookup', args });
    if (args.word === 'bad') {
      // The second text is for the person. The model must never get it.
      return Promise.reject(new ToolError('No such word.', "Eves couldn't find that word."));
    }
    return Promise.resolve({ text: `definition of ${args.word}`, summary: args.word });
  },
});

const look = defineTool<Record<string, never>>({
  name: 'look',
  description: 'Take a picture.',
  parameters: { type: 'object', properties: {} },
  readOnly: true,
  needsVision: true,
  run() {
    calls.push({ name: 'look', args: {} });
    return Promise.resolve({ text: 'a picture', image: 'data:image/jpeg;base64,AA==' });
  },
});

const toolContext: ToolContext = {
  vision: true,
  authorize: () => Promise.resolve(),
  signal: new AbortController().signal,
  tabs: {
    currentTabId: 1,
    list: () => Promise.resolve([]),
    create: () => Promise.resolve(2),
    switchTo: () => Promise.resolve(),
  },
};

describe('runAgent', () => {
  let server: MockLlmServer;
  let events: BackgroundEvent[];

  beforeEach(async () => {
    server = await startMockLlmServer();
    events = [];
    calls.length = 0;
  });

  afterEach(async () => {
    await server.close();
  });

  function deps(overrides: Partial<AgentDeps> = {}): AgentDeps {
    return {
      server: { baseUrl: server.url, apiKey: '' },
      model: 'mock-vision',
      settings: { ...DEFAULT_SETTINGS.agent },
      tools: [lookup, look] as Tool<never>[],
      toolContext,
      toolMode: 'native',
      signal: new AbortController().signal,
      emit: (e) => events.push(e),
      ...overrides,
    };
  }

  const input = {
    id: 'run1',
    messages: [{ role: 'user' as const, content: 'Define otter.' }],
    startingPoint: 'Tab 1: Example — https://example.com/',
  };

  function finalTurn(): AssistantTurn {
    return events.reduce((t, e) => applyToTurn(t, e), startAssistantTurn('run1'));
  }

  function chatBodies() {
    return server.requests
      .filter((r) => r.path === '/v1/chat/completions')
      .map((r) => r.body as { messages: { role: string; content: unknown }[]; tools?: unknown[] });
  }

  it('says once when the first reply is there, before the first tool runs', async () => {
    server.enqueue(
      { error: { status: 400, body: '{"error":{"message":"model does not support tools"}}' } },
      { content: '<tool_call>{"name":"lookup","arguments":{"word":"otter"}}</tool_call>' },
      { content: 'An otter is a mammal.' },
    );
    const seen: { requests: number; tools: number }[] = [];
    const onFirstReply = () => {
      seen.push({ requests: chatBodies().length, tools: calls.length });
    };
    expect(await runAgent(input, deps({ onFirstReply }))).toBe('answered');
    // The refused request got no reply.
    expect(seen).toEqual([{ requests: 2, tools: 0 }]);
  });

  it('says nothing about a first reply when there is none', async () => {
    server.enqueue({ error: { status: 500, body: '' } });
    const onFirstReply = vi.fn();
    expect(await runAgent(input, deps({ onFirstReply }))).toBe('error');
    expect(onFirstReply).not.toHaveBeenCalled();
  });

  it('runs tools until the model answers', async () => {
    server.enqueue(
      { content: 'Let me check.', toolCalls: [{ name: 'lookup', arguments: { word: 'otter' } }] },
      { toolCalls: [{ name: 'look', arguments: {} }] },
      { content: 'An otter is a mammal.' },
    );
    expect(await runAgent(input, deps())).toBe('answered');

    expect(calls.map((c) => c.name)).toEqual(['lookup', 'look']);
    const turn = finalTurn();
    expect(turn.status).toBe('done');
    expect(turn.content).toBe('An otter is a mammal.');
    expect(turn.steps).toEqual([
      { id: 'run1:1', kind: 'note', text: 'Let me check.' },
      {
        id: 'run1:2',
        kind: 'tool',
        name: 'lookup',
        args: { word: 'otter' },
        status: 'done',
        summary: 'otter',
      },
      { id: 'run1:3', kind: 'tool', name: 'look', args: {}, status: 'done', hasImage: true },
    ]);

    const [first, , third] = chatBodies();
    expect(first?.tools).toHaveLength(2);
    expect(first?.messages[0]?.role).toBe('system');
    expect(JSON.stringify(first?.messages[0])).toContain('https://example.com/');
    // Tool results go back as tool messages; images as a user message.
    expect(third?.messages.map((m) => m.role)).toEqual([
      'system',
      'user',
      'assistant',
      'tool',
      'assistant',
      'tool',
      'user',
    ]);
    expect(JSON.stringify(third?.messages[6])).toContain('image_url');
  });

  it('reports tool errors to the model so it can recover', async () => {
    server.enqueue(
      { toolCalls: [{ name: 'lookup', arguments: { word: 'bad' } }] },
      { toolCalls: [{ name: 'nonexistent', arguments: {} }] },
      { content: 'Gave up.' },
    );
    await runAgent(input, deps());
    const steps = finalTurn().steps ?? [];
    expect(steps.map((s) => (s.kind === 'tool' ? s.status : s.kind))).toEqual(['error', 'error']);
    const last = chatBodies()[2]?.messages ?? [];
    expect(JSON.stringify(last)).toContain('Error: No such word.');
    expect(JSON.stringify(last)).toContain('There is no tool named');
  });

  it('describes tools in the prompt in text mode and parses the reply', async () => {
    server.enqueue(
      { content: '<tool_call>{"name": "lookup", "arguments": {"word": "sea"}}</tool_call>' },
      { content: 'Done.' },
    );
    await runAgent(input, deps({ toolMode: 'text' }));
    const [first, second] = chatBodies();
    expect(first?.tools).toBeUndefined();
    expect(JSON.stringify(first?.messages[0])).toContain('<tool_call>');
    expect(second?.messages.at(-1)).toEqual({
      role: 'user',
      content: '<tool_result name="lookup">\ndefinition of sea\n</tool_result>',
    });
    expect(finalTurn().content).toBe('Done.');
  });

  it('switches to text mode when the server refuses tools', async () => {
    server.enqueue(
      { error: { status: 400, body: '{"error":{"message":"model does not support tools"}}' } },
      { content: 'Answer without tools.' },
    );
    expect(await runAgent(input, deps())).toBe('answered');
    expect(chatBodies()[1]?.tools).toBeUndefined();
    expect(finalTurn().steps).toEqual([
      {
        id: 'run1:1',
        kind: 'note',
        text: "This model doesn't accept tools through the API, so Eves describes them in the prompt instead.",
      },
    ]);
  });

  it('puts a bare exception in parentheses after what to do', async () => {
    const complete = () => Promise.reject(new TypeError('network error'));
    expect(await runAgent(input, deps({ complete }))).toBe('error');
    expect(events).toEqual([
      {
        type: 'chat.error',
        id: 'run1',
        kind: 'unknown',
        message: "Eves couldn't finish the reply. Try again. (network error)",
      },
    ]);
  });

  it("shows the server's error as it was written", async () => {
    const complete = () => Promise.reject(new ProviderError('server', 'The server failed.', 500));
    expect(await runAgent(input, deps({ complete }))).toBe('error');
    expect(events).toEqual([
      { type: 'chat.error', id: 'run1', kind: 'server', message: 'The server failed.' },
    ]);
  });

  it('says it was stopped when a request was cut off by Stop', async () => {
    const complete = () => Promise.reject(new ProviderError('aborted', 'Request stopped.'));
    expect(await runAgent(input, deps({ complete }))).toBe('stopped');
    expect(finalTurn().status).toBe('stopped');
  });

  // The person's notes and errors changed; what goes to the model must not.
  describe('what the model receives', () => {
    const crash = defineTool<Record<string, never>>({
      name: 'crash',
      description: 'Throws.',
      parameters: { type: 'object', properties: {} },
      readOnly: true,
      run: () => Promise.reject(new TypeError('x is undefined')),
    });
    const call = (id: string, name: string, args: string): ToolCall => ({
      id,
      type: 'function',
      function: { name, arguments: args },
    });
    const reply = (content: string, toolCalls: ToolCall[] = []): Completion => ({
      content,
      reasoning: '',
      toolCalls,
      finishReason: 'stop',
    });

    /** Runs the agent on scripted replies, and returns the messages of each request. */
    async function requests(script: (Completion | Error)[], overrides: Partial<AgentDeps> = {}) {
      const sent: ChatMessage[][] = [];
      await runAgent(
        input,
        deps({
          tools: [lookup, crash] as Tool<never>[],
          complete: (_server, req) => {
            sent.push(structuredClone(req.messages));
            const next = script.shift() ?? reply('Done.');
            return next instanceof Error ? Promise.reject(next) : Promise.resolve(next);
          },
          ...overrides,
        }),
      );
      return sent;
    }

    it('is the plain result or error of each tool call, up to the step limit', async () => {
      const calls = [
        call('c1', 'lookup', '{"word":"otter"}'),
        call('c2', 'lookup', '{"word":"bad"}'),
        call('c3', 'crash', '{}'),
        call('c4', 'nonexistent', '{}'),
        call('c5', 'lookup', '{oops'),
        call('c6', 'lookup', '[]'),
      ];
      const again = [call('c7', 'lookup', '{"word":"otter"}')];
      const sent = await requests([reply('', calls), reply('', again)], {
        settings: { ...DEFAULT_SETTINGS.agent, maxSteps: 2 },
      });
      expect(finalTurn().finishReason).toBe('max_steps');
      expect(sent).toHaveLength(2);
      const tool = (id: string, content: string) => ({ role: 'tool', content, tool_call_id: id });
      expect(sent[1]).toEqual([
        {
          role: 'system',
          content: agentSystemPrompt({ vision: true, startingPoint: input.startingPoint }),
        },
        { role: 'user', content: 'Define otter.' },
        { role: 'assistant', content: null, tool_calls: calls },
        tool('c1', 'definition of otter'),
        tool('c2', 'Error: No such word.'),
        tool('c3', 'Error: x is undefined'),
        tool('c4', 'Error: There is no tool named "nonexistent". Available: lookup, crash.'),
        tool('c5', 'Error: The arguments were not valid JSON: {oops'),
        tool('c6', 'Error: The arguments must be a JSON object.'),
      ]);
    });

    it('has no trace of the note when the server refuses tools', async () => {
      const refused = new ProviderError('bad_request', 'model does not support tools', 400);
      const text = '<tool_call>{"name": "lookup", "arguments": {"word": "bad"}}</tool_call>';
      const sent = await requests([refused, reply(text)]);
      expect(sent[2]).toEqual([
        {
          role: 'system',
          content: agentSystemPrompt({
            vision: true,
            startingPoint: input.startingPoint,
            textTools: textToolsPrompt([lookup, crash] as Tool<never>[]),
          }),
        },
        { role: 'user', content: 'Define otter.' },
        { role: 'assistant', content: text },
        {
          role: 'user',
          content: '<tool_result name="lookup">\nError: No such word.\n</tool_result>',
        },
      ]);
    });
  });

  it('stops at the step limit', async () => {
    for (let i = 0; i < 3; i++) {
      server.enqueue({ toolCalls: [{ name: 'lookup', arguments: { word: String(i) } }] });
    }
    const outcome = await runAgent(
      input,
      deps({ settings: { ...DEFAULT_SETTINGS.agent, maxSteps: 2 } }),
    );
    expect(outcome).toBe('max_steps');
    expect(calls).toHaveLength(2);
    const turn = finalTurn();
    expect(turn).toMatchObject({ status: 'done', finishReason: 'max_steps' });
    // The reply says so once; the step list has the steps only.
    expect(turn.steps?.map((s) => s.kind)).toEqual(['tool', 'tool']);
  });

  it('sends the step cap and low effort, and persists after each step', async () => {
    server.enqueue(
      { toolCalls: [{ name: 'lookup', arguments: { word: 'a' } }] },
      { content: 'ok' },
    );
    const saved: number[] = [];
    await runAgent(
      input,
      deps({
        onStep: (t) => {
          saved.push(t.length);
          return Promise.resolve();
        },
      }),
    );
    expect(saved).toEqual([3]);
    expect(server.requests[0]?.body).toMatchObject({ max_tokens: 2048, reasoning_effort: 'low' });
  });
});

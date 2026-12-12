import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { runChat } from '../../../src/agent/chat.ts';
import type { BackgroundEvent } from '../../../src/agent/protocol.ts';
import { DEFAULT_SETTINGS, mergeSettings, type Settings } from '../../../src/storage/settings.ts';
import { startMockLlmServer, type MockLlmServer } from '../../mock-llm/server.ts';

describe('runChat', () => {
  let server: MockLlmServer;
  let settings: Settings;

  beforeEach(async () => {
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
});

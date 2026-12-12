import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { startMockLlmServer, type MockLlmServer } from '../mock-llm/server.ts';

describe('mock LLM server', () => {
  let server: MockLlmServer;

  beforeEach(async () => {
    server = await startMockLlmServer();
  });

  afterEach(async () => {
    await server.close();
  });

  it('lists models', async () => {
    const res = await fetch(`${server.url}/v1/models`);
    const body = (await res.json()) as { data: { id: string }[] };
    expect(body.data.map((m) => m.id)).toEqual(['mock-vision', 'mock-text']);
  });

  it('returns queued replies in order and records requests', async () => {
    server.enqueue({ content: 'first' }, { content: 'second' });
    const ask = async () => {
      const res = await fetch(`${server.url}/v1/chat/completions`, {
        method: 'POST',
        body: JSON.stringify({ model: 'mock-text', messages: [{ role: 'user', content: 'hi' }] }),
      });
      const body = (await res.json()) as { choices: { message: { content: string } }[] };
      return body.choices[0]?.message.content;
    };
    expect(await ask()).toBe('first');
    expect(await ask()).toBe('second');
    expect(server.requests).toHaveLength(2);
    expect(server.requests[0]?.body).toMatchObject({ model: 'mock-text' });
  });

  it('streams reasoning, content and tool calls as server-sent events', async () => {
    server.enqueue({
      reasoning: 'Thinking it over.',
      content: 'Hello there',
      toolCalls: [{ name: 'navigate', arguments: { url: 'https://example.com' } }],
    });
    const res = await fetch(`${server.url}/v1/chat/completions`, {
      method: 'POST',
      body: JSON.stringify({ model: 'mock-text', stream: true, messages: [] }),
    });
    const text = await res.text();
    expect(res.headers.get('content-type')).toBe('text/event-stream');
    expect(text).toContain('"reasoning_content"');
    expect(text).toContain('"tool_calls"');
    expect(text.trimEnd().endsWith('data: [DONE]')).toBe(true);
  });

  it('rejects requests without the configured key', async () => {
    server.setApiKey('secret');
    expect((await fetch(`${server.url}/v1/models`)).status).toBe(401);
    const ok = await fetch(`${server.url}/v1/models`, {
      headers: { Authorization: 'Bearer secret' },
    });
    expect(ok.status).toBe(200);
  });
});

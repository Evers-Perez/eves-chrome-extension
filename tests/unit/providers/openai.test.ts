import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  apiUrl,
  buildRequestBody,
  complete,
  listModels,
  serverRoot,
  streamChat,
} from '../../../src/providers/openai.ts';
import { ProviderError, type StreamEvent } from '../../../src/providers/types.ts';
import { startMockLlmServer, type MockLlmServer } from '../../mock-llm/server.ts';

describe('URL handling', () => {
  it.each([
    ['http://localhost:11434', 'http://localhost:11434'],
    ['http://localhost:11434/', 'http://localhost:11434'],
    ['http://localhost:11434/v1', 'http://localhost:11434'],
    ['  http://host/v1/  ', 'http://host'],
  ])('normalizes %s', (input, expected) => {
    expect(serverRoot(input)).toBe(expected);
  });

  it('joins paths onto the root', () => {
    expect(apiUrl('http://h/v1/', '/v1/models')).toBe('http://h/v1/models');
  });
});

describe('buildRequestBody', () => {
  it('omits optional fields that are not set', () => {
    expect(buildRequestBody({ model: 'm', messages: [] }, false)).toEqual({
      model: 'm',
      messages: [],
      stream: false,
    });
  });

  it('includes caps, effort, tools and usage reporting when streaming', () => {
    const body = buildRequestBody(
      {
        model: 'm',
        messages: [],
        maxTokens: 100,
        reasoningEffort: 'low',
        tools: [{ type: 'function', function: { name: 't', description: 'd', parameters: {} } }],
      },
      true,
    );
    expect(body).toMatchObject({
      max_tokens: 100,
      reasoning_effort: 'low',
      stream_options: { include_usage: true },
    });
    expect(body.tools).toHaveLength(1);
  });
});

describe('OpenAI-compatible client', () => {
  let server: MockLlmServer;
  const config = () => ({ baseUrl: server.url, apiKey: '' });

  beforeEach(async () => {
    server = await startMockLlmServer();
  });

  afterEach(async () => {
    await server.close();
  });

  it('lists models sorted by name', async () => {
    expect(await listModels(config())).toEqual(['mock-text', 'mock-vision']);
  });

  it('sends the API key as a bearer token', async () => {
    server.setApiKey('k1');
    await expect(listModels(config())).rejects.toMatchObject({ kind: 'unauthorized' });
    expect(await listModels({ baseUrl: server.url, apiKey: 'k1' })).toHaveLength(2);
  });

  it('streams reasoning, then content, then the finish reason', async () => {
    server.enqueue({ reasoning: 'Let me think.', content: 'Hello there, friend.' });
    const events: StreamEvent[] = [];
    for await (const e of streamChat(config(), { model: 'mock-text', messages: [] })) {
      events.push(e);
    }
    const text = (type: string) =>
      events
        .filter((e) => e.type === type)
        .map((e) => ('text' in e ? e.text : ''))
        .join('');
    expect(text('reasoning')).toBe('Let me think.');
    expect(text('content')).toBe('Hello there, friend.');
    expect(events.at(-1)).toEqual({
      type: 'done',
      finishReason: 'stop',
      usage: { promptTokens: 10, completionTokens: 5 },
    });
  });

  it('assembles tool calls streamed in pieces', async () => {
    server.enqueue({
      toolCalls: [
        { name: 'navigate', arguments: { url: 'https://example.com/a/long/path' } },
        { name: 'get_page_text', arguments: {} },
      ],
    });
    const result = await complete(config(), { model: 'mock-text', messages: [] });
    expect(result.finishReason).toBe('tool_calls');
    expect(result.toolCalls.map((c) => c.function.name)).toEqual(['navigate', 'get_page_text']);
    expect(JSON.parse(result.toolCalls[0]?.function.arguments ?? '')).toEqual({
      url: 'https://example.com/a/long/path',
    });
    expect(result.toolCalls[0]?.id).toMatch(/^call_0_/);
  });

  it('splits inline <think> tags out of the content', async () => {
    server.enqueue({ content: '<think>hidden plan</think>\n\nVisible answer' });
    const result = await complete(config(), { model: 'mock-text', messages: [] });
    expect(result).toMatchObject({ reasoning: 'hidden plan', content: 'Visible answer' });
  });

  it('turns HTTP errors into typed provider errors', async () => {
    server.enqueue({ error: { status: 403, body: '' } });
    const err = await complete(config(), { model: 'm', messages: [] }).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ProviderError);
    expect(err).toMatchObject({ kind: 'forbidden', status: 403 });

    server.enqueue({ error: { status: 400, body: '{"error":{"message":"model not found"}}' } });
    await expect(complete(config(), { model: 'm', messages: [] })).rejects.toThrow(
      /model not found/,
    );
  });

  it('reports an unreachable server', async () => {
    await expect(listModels({ baseUrl: 'http://127.0.0.1:9', apiKey: '' })).rejects.toMatchObject({
      kind: 'unreachable',
    });
  });

  it('stops when aborted', async () => {
    server.enqueue({ content: 'a long answer that streams slowly', chunkDelayMs: 50 });
    const controller = new AbortController();
    const seen: string[] = [];
    const run = complete(config(), { model: 'm', messages: [] }, controller.signal, (e) => {
      if (e.type === 'content') {
        seen.push(e.text);
        controller.abort();
      }
    });
    await expect(run).rejects.toMatchObject({ kind: 'aborted' });
    expect(seen).toHaveLength(1);
  });
});

import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { getOllamaCapabilities } from '../../../src/providers/ollama.ts';
import { startMockLlmServer, type MockLlmServer } from '../../mock-llm/server.ts';

describe('getOllamaCapabilities', () => {
  let server: MockLlmServer;
  const config = () => ({ baseUrl: `${server.url}/v1`, apiKey: '' });

  beforeEach(async () => {
    server = await startMockLlmServer();
  });

  afterEach(async () => {
    await server.close();
  });

  it('reads vision, tools and thinking from /api/show', async () => {
    expect(await getOllamaCapabilities(config(), 'mock-vision')).toEqual({
      vision: true,
      tools: true,
      thinking: true,
    });
    expect(await getOllamaCapabilities(config(), 'mock-text')).toEqual({
      vision: false,
      tools: true,
      thinking: false,
    });
  });

  it('returns null when the server cannot say', async () => {
    expect(await getOllamaCapabilities(config(), 'unknown-model')).toBeNull();
    expect(
      await getOllamaCapabilities({ baseUrl: 'http://127.0.0.1:9', apiKey: '' }, 'x'),
    ).toBeNull();
  });
});

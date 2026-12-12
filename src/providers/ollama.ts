// Ollama extras that the OpenAI-compatible API does not cover.
import { request } from './openai.ts';
import { ProviderError, type ModelCapabilities, type ServerConfig } from './types.ts';

/**
 * Asks Ollama's /api/show what a model supports. Returns null when the server
 * is not Ollama (or hides the route), so callers can fall back to settings.
 */
export async function getOllamaCapabilities(
  config: ServerConfig,
  model: string,
  signal?: AbortSignal,
): Promise<ModelCapabilities | null> {
  try {
    const res = await request(config, '/api/show', {
      method: 'POST',
      body: JSON.stringify({ model }),
      signal,
    });
    const body = (await res.json()) as { capabilities?: unknown };
    if (!Array.isArray(body.capabilities)) return null;
    const caps = new Set(body.capabilities.filter((c): c is string => typeof c === 'string'));
    return {
      vision: caps.has('vision'),
      tools: caps.has('tools'),
      thinking: caps.has('thinking'),
    };
  } catch (err) {
    if (err instanceof ProviderError && err.kind === 'aborted') throw err;
    return null;
  }
}

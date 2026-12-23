// The settings page's "Test connection": list models, time the round trip,
// and report a readable error.
import { listModels } from './openai.ts';
import { ProviderError, type ServerConfig } from './types.ts';

export type ConnectionResult =
  { ok: true; models: string[]; elapsedMs: number } | { ok: false; message: string; kind: string };

export async function testConnection(
  config: ServerConfig,
  signal?: AbortSignal,
): Promise<ConnectionResult> {
  const started = performance.now();
  try {
    const models = await listModels(config, signal);
    return { ok: true, models, elapsedMs: Math.round(performance.now() - started) };
  } catch (err) {
    if (err instanceof ProviderError) return { ok: false, message: err.message, kind: err.kind };
    // Not what a model server sends, such as a web page.
    const detail = err instanceof Error ? err.message : String(err);
    return {
      ok: false,
      message: `Eves couldn't read the server's answer. Check the address.${detail ? ` (${detail})` : ''}`,
      kind: 'unknown',
    };
  }
}

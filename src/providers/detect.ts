// Looks for LLM servers on this computer at the usual addresses, for first-run
// setup. Each candidate is tried in turn with a short timeout.
import { syncServerOriginRule } from '../browser/server-origin.ts';
import { testConnection } from './connection.ts';

export interface Candidate {
  name: string;
  baseUrl: string;
}

export const DEFAULT_CANDIDATES: Candidate[] = [
  { name: 'Ollama', baseUrl: 'http://localhost:11434' },
  { name: 'LM Studio', baseUrl: 'http://localhost:1234' },
  { name: 'llama.cpp server', baseUrl: 'http://localhost:8080' },
  { name: 'vLLM', baseUrl: 'http://localhost:8000' },
  { name: 'Jan', baseUrl: 'http://localhost:1337' },
];

export interface FoundServer extends Candidate {
  models: string[];
}

/** Lists a server's models, or returns null if nothing answers in time. */
export type Probe = (baseUrl: string, signal: AbortSignal) => Promise<string[] | null>;

export const probeServer: Probe = async (baseUrl, signal) => {
  // Point the Origin rule at the candidate first (Ollama refuses extension origins).
  await syncServerOriginRule(baseUrl);
  const result = await testConnection({ baseUrl, apiKey: '' }, signal);
  // A server that wants a key still counts as found.
  if (result.ok) return result.models;
  return result.kind === 'unauthorized' || result.kind === 'forbidden' ? [] : null;
};

export async function detectServers(
  options: { candidates?: Candidate[]; probe?: Probe; timeoutMs?: number } = {},
): Promise<FoundServer[]> {
  const { candidates = DEFAULT_CANDIDATES, probe = probeServer, timeoutMs = 1500 } = options;
  const found: FoundServer[] = [];
  for (const candidate of candidates) {
    const controller = new AbortController();
    const timer = setTimeout(() => {
      controller.abort();
    }, timeoutMs);
    try {
      const models = await probe(candidate.baseUrl, controller.signal);
      if (models) found.push({ ...candidate, models });
    } catch {
      // Nothing there.
    } finally {
      clearTimeout(timer);
    }
  }
  return found;
}

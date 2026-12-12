import { describe, expect, it } from 'vitest';
import { detectServers, type Probe } from '../../../src/providers/detect.ts';

describe('detectServers', () => {
  it('reports the candidates that answer, with their models', async () => {
    const probe: Probe = (baseUrl) =>
      Promise.resolve(
        baseUrl.endsWith(':11434') ? ['llama3:8b'] : baseUrl.endsWith(':1234') ? [] : null,
      );
    const found = await detectServers({ probe });
    expect(found).toEqual([
      { name: 'Ollama', baseUrl: 'http://localhost:11434', models: ['llama3:8b'] },
      { name: 'LM Studio', baseUrl: 'http://localhost:1234', models: [] },
    ]);
  });

  it('gives up on candidates that hang or fail', async () => {
    const probe: Probe = (baseUrl, signal) =>
      baseUrl.endsWith(':8080')
        ? Promise.reject(new Error('refused'))
        : new Promise((_resolve, reject) => {
            signal.addEventListener('abort', () => {
              reject(new Error('timeout'));
            });
          });
    const started = Date.now();
    const found = await detectServers({
      probe,
      timeoutMs: 20,
      candidates: [
        { name: 'A', baseUrl: 'http://localhost:9' },
        { name: 'B', baseUrl: 'http://localhost:8080' },
      ],
    });
    expect(found).toEqual([]);
    expect(Date.now() - started).toBeLessThan(1000);
  });
});

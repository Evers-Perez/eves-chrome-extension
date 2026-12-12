import { describe, expect, it } from 'vitest';
import { buildServerOriginRule } from '../../../src/browser/server-origin.ts';

describe('buildServerOriginRule', () => {
  it('removes the Origin header only for the extension and the server prefix', () => {
    const rule = buildServerOriginRule('http://localhost:11434/v1/', 'extid');
    expect(rule).toMatchObject({
      action: {
        type: 'modifyHeaders',
        requestHeaders: [{ header: 'origin', operation: 'remove' }],
      },
      condition: { urlFilter: '|http://localhost:11434/', initiatorDomains: ['extid'] },
    });
  });

  it('keeps a path prefix so other services on the host are untouched', () => {
    const rule = buildServerOriginRule('https://gpu.example/ollama', 'extid');
    expect(rule?.condition.urlFilter).toBe('|https://gpu.example/ollama/');
  });

  it('rejects URLs it cannot scope safely', () => {
    expect(buildServerOriginRule('not a url', 'x')).toBeNull();
    expect(buildServerOriginRule('file:///etc', 'x')).toBeNull();
    expect(buildServerOriginRule('http://h/a*b', 'x')).toBeNull();
  });
});

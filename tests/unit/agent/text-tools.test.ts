import { describe, expect, it } from 'vitest';
import {
  formatTextToolResult,
  parseTextToolCalls,
  textToolsPrompt,
} from '../../../src/agent/text-tools.ts';
import { readPage } from '../../../src/tools/read-page.ts';

describe('parseTextToolCalls', () => {
  it('reads tagged calls and keeps the surrounding text', () => {
    const { calls, text } = parseTextToolCalls(
      'Let me look.\n<tool_call>{"name": "find", "arguments": {"query": "cart"}}</tool_call>',
    );
    expect(text).toBe('Let me look.');
    expect(calls).toEqual([
      {
        id: 'text_call_0',
        type: 'function',
        function: { name: 'find', arguments: '{"query":"cart"}' },
      },
    ]);
  });

  it('accepts an unclosed tag at the end of the reply', () => {
    const { calls } = parseTextToolCalls('<tool_call>{"name": "read_page", "arguments": {}}');
    expect(calls[0]?.function.name).toBe('read_page');
  });

  it('accepts fenced JSON and bare JSON with args or parameters', () => {
    expect(
      parseTextToolCalls('```json\n{"name": "navigate", "args": {"url": "x.com"}}\n```').calls[0]
        ?.function,
    ).toEqual({ name: 'navigate', arguments: '{"url":"x.com"}' });
    expect(
      parseTextToolCalls('{"name": "zoom", "parameters": {"x": 1}}').calls[0]?.function.arguments,
    ).toBe('{"x":1}');
  });

  it('leaves ordinary answers alone', () => {
    const answer = 'The price is {"usd": 5} per rock. ```json\n{"a": 1}\n```';
    expect(parseTextToolCalls(answer)).toEqual({ calls: [], text: answer });
  });
});

describe('text tool prompt and results', () => {
  it('describes each tool and the call format', () => {
    const prompt = textToolsPrompt([readPage]);
    expect(prompt).toContain('- read_page:');
    expect(prompt).toContain('<tool_call>');
  });

  it('wraps results and errors', () => {
    expect(formatTextToolResult('find', { text: 'ok' })).toBe(
      '<tool_result name="find">\nok\n</tool_result>',
    );
    expect(formatTextToolResult('find', { error: 'bad' })).toContain('Error: bad');
  });
});

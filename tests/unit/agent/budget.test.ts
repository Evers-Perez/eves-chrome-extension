import { describe, expect, it } from 'vitest';
import {
  estimateTokens,
  fitToBudget,
  IMAGE_REMOVED,
  IMAGE_TOKENS,
  RESULT_SHORTENED,
} from '../../../src/agent/budget.ts';
import type { ChatMessage } from '../../../src/providers/types.ts';

const shot = (n: number): ChatMessage => ({
  role: 'user',
  content: [
    { type: 'text', text: `shot ${String(n)}` },
    { type: 'image_url', image_url: { url: 'data:image/jpeg;base64,AAAA' } },
  ],
});

const toolResult = (text: string, id = 'c'): ChatMessage => ({
  role: 'tool',
  content: text,
  tool_call_id: id,
});

describe('estimateTokens', () => {
  it('counts text by length and images at a flat cost', () => {
    expect(estimateTokens([{ role: 'user', content: 'x'.repeat(35) }])).toBe(14);
    expect(estimateTokens([shot(1)])).toBe(4 + 2 + IMAGE_TOKENS);
  });
});

describe('fitToBudget', () => {
  const head: ChatMessage[] = [
    { role: 'system', content: 'system' },
    { role: 'user', content: 'task' },
  ];

  it('keeps only the newest screenshot', () => {
    const out = fitToBudget([...head, shot(1), shot(2), shot(3)], { budget: 1e9 });
    const images = out.filter(
      (m) => typeof m.content !== 'string' && m.content?.some((p) => p.type === 'image_url'),
    );
    expect(images).toEqual([shot(3)]);
    expect(JSON.stringify(out[2])).toContain(IMAGE_REMOVED);
  });

  it('keeps images the user attached to the task', () => {
    const task = shot(0);
    const system: ChatMessage = { role: 'system', content: 'system' };
    const out = fitToBudget([system, task, shot(1), shot(2)], {
      budget: 1e9,
      keepLeading: 2,
    });
    expect(out[1]).toEqual(task);
    expect(JSON.stringify(out[2])).toContain(IMAGE_REMOVED);
    expect(out[3]).toEqual(shot(2));
  });

  it('shortens the oldest tool results first and leaves recent ones alone', () => {
    const big = 'x'.repeat(10_000);
    const messages = [
      ...head,
      toolResult(big, '1'),
      toolResult(big, '2'),
      toolResult(big, '3'),
      { role: 'assistant', content: 'a' } as ChatMessage,
      toolResult(big, '4'),
      { role: 'assistant', content: 'b' } as ChatMessage,
      { role: 'user', content: 'c' } as ChatMessage,
    ];
    const out = fitToBudget(messages, { budget: 6_000 });
    const contents = out.map((m) => (typeof m.content === 'string' ? m.content : ''));
    expect(contents[2]).toContain(RESULT_SHORTENED);
    expect(contents[3]).toContain(RESULT_SHORTENED);
    expect(contents[4]).toBe(big); // enough was freed before reaching it
    expect(contents[6]).toBe(big); // recent
    expect(estimateTokens(out)).toBeLessThan(estimateTokens(messages));
    expect(out[0]).toEqual(head[0]);
  });

  it('does nothing when the messages already fit', () => {
    const messages = [...head, toolResult('small')];
    expect(fitToBudget(messages, { budget: 1000 })).toEqual(messages);
  });
});

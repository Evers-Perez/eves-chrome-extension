import { describe, expect, it } from 'vitest';
import { ThinkTagSplitter } from '../../../src/providers/think-tags.ts';

function run(chunks: string[]) {
  const s = new ThinkTagSplitter();
  let reasoning = '';
  let content = '';
  for (const c of [...chunks.map((x) => s.push(x)), s.flush()]) {
    reasoning += c.reasoning;
    content += c.content;
  }
  return { reasoning, content };
}

describe('ThinkTagSplitter', () => {
  it('passes plain text through as content', () => {
    expect(run(['Hello ', 'world'])).toEqual({ reasoning: '', content: 'Hello world' });
  });

  it('separates a think block from the answer', () => {
    expect(run(['<think>plan</think>\n\nAnswer'])).toEqual({
      reasoning: 'plan',
      content: 'Answer',
    });
  });

  it('handles tags split across chunks', () => {
    expect(run(['<th', 'ink>pl', 'an</thi', 'nk>Ans', 'wer'])).toEqual({
      reasoning: 'plan',
      content: 'Answer',
    });
  });

  it('keeps a lone "<" that is not a tag', () => {
    expect(run(['a <', ' b'])).toEqual({ reasoning: '', content: 'a < b' });
  });

  it('flushes held-back text at the end', () => {
    expect(run(['x <th'])).toEqual({ reasoning: '', content: 'x <th' });
  });
});

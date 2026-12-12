import { describe, expect, it } from 'vitest';
import { toPageContext } from '../../../src/browser/page-text.ts';

const base = { title: 'T', url: 'https://x.test/', selection: '' };

describe('toPageContext', () => {
  it('keeps text within the budget', () => {
    expect(toPageContext({ ...base, text: 'short' }, 100)).toEqual({
      title: 'T',
      url: 'https://x.test/',
      text: 'short',
      truncated: false,
    });
  });

  it('cuts text over the budget and says so', () => {
    const ctx = toPageContext({ ...base, text: 'x'.repeat(50) }, 10);
    expect(ctx.text).toHaveLength(10);
    expect(ctx.truncated).toBe(true);
  });

  it('puts the selection first', () => {
    const ctx = toPageContext({ ...base, text: 'page body', selection: 'chosen' }, 1000);
    expect(ctx.text).toBe('Selected by the user:\nchosen\n\nFull page:\npage body');
  });
});

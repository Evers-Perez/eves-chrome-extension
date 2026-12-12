import { describe, expect, it } from 'vitest';
import { formatPageMap, searchLines } from '../../../src/browser/page-map.ts';

describe('searchLines', () => {
  const lines = [
    'heading 1 "Cart"',
    '[e1] button "Add to cart"',
    'text "Your cart is empty"',
    '[e2] link "Checkout"',
  ];

  it('ranks lines by matching words, elements with refs first', () => {
    expect(searchLines(lines, 'cart')).toEqual([
      '[e1] button "Add to cart"',
      'heading 1 "Cart"',
      'text "Your cart is empty"',
    ]);
  });

  it('ignores case and punctuation, and returns nothing for empty queries', () => {
    expect(searchLines(lines, 'CHECKOUT!')).toEqual(['[e2] link "Checkout"']);
    expect(searchLines(lines, ' ? ')).toEqual([]);
  });
});

describe('formatPageMap', () => {
  it('describes the page and viewport', () => {
    const text = formatPageMap({
      title: '',
      url: 'https://x.test/',
      lines: [],
      truncated: false,
      viewport: { width: 800, height: 600, scrollY: 0, pageHeight: 2000 },
    });
    expect(text).toBe(
      'Page: (untitled)\nURL: https://x.test/\nViewport 800x600, scrolled to 0 of 2000\n\n(no elements found)',
    );
  });
});

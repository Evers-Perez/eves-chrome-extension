import { describe, expect, it } from 'vitest';
import { toolsFor } from '../../../src/tools/index.ts';
import { normalizeUrl } from '../../../src/tools/navigate.ts';
import { numberArg, stringArg, ToolError } from '../../../src/tools/types.ts';

describe('normalizeUrl', () => {
  it('adds https to bare hosts and keeps full URLs', () => {
    expect(normalizeUrl('example.com/a')).toBe('https://example.com/a');
    expect(normalizeUrl(' http://x.test ')).toBe('http://x.test/');
  });

  it('resolves relative links against the current page', () => {
    expect(normalizeUrl('/about', 'https://shop.test/products/1')).toBe('https://shop.test/about');
    expect(normalizeUrl('../2', 'https://shop.test/products/1/')).toBe(
      'https://shop.test/products/2',
    );
    expect(normalizeUrl('?page=2', 'https://shop.test/list')).toBe('https://shop.test/list?page=2');
    expect(() => normalizeUrl('/about')).toThrow(ToolError);
    expect(() => normalizeUrl('/about', 'chrome://newtab/')).toThrow(ToolError);
  });

  it('refuses non-web schemes', () => {
    for (const bad of [
      'javascript:alert(1)',
      'chrome://settings',
      'file:///etc/passwd',
      'data:,x',
    ]) {
      expect(() => normalizeUrl(bad)).toThrow(ToolError);
    }
  });
});

describe('argument helpers', () => {
  it('read strings and numbers, or explain what is wrong', () => {
    expect(stringArg({ q: 'x' }, 'q')).toBe('x');
    expect(stringArg({}, 'q', false)).toBe('');
    expect(() => stringArg({ q: '' }, 'q')).toThrow('"q" must be a non-empty string.');
    expect(numberArg({ n: '42' }, 'n')).toBe(42);
    expect(numberArg({}, 'n', 7)).toBe(7);
    expect(() => numberArg({ n: 'abc' }, 'n')).toThrow('"n" must be a number.');
  });
});

describe('toolsFor', () => {
  it('leaves out image tools for text-only models', () => {
    const names = (vision: boolean) => toolsFor({ vision }).map((t) => t.name);
    expect(names(true)).toContain('screenshot');
    expect(names(false)).not.toContain('screenshot');
    expect(names(false)).not.toContain('zoom');
    expect(names(false)).toContain('read_page');
  });
});

import { describe, expect, it } from 'vitest';
import { parseChord, parseKeys } from '../../../src/browser/keys.ts';

describe('parseChord', () => {
  it('parses named keys', () => {
    expect(parseChord('Enter')).toMatchObject({
      key: 'Enter',
      keyCode: 13,
      text: '\r',
      modifiers: 0,
    });
    expect(parseChord('esc')).toMatchObject({ key: 'Escape', keyCode: 27 });
    expect(parseChord('F5')).toMatchObject({ key: 'F5', keyCode: 116 });
  });

  it('parses characters and modifiers', () => {
    expect(parseChord('a')).toMatchObject({ key: 'a', code: 'KeyA', text: 'a', modifiers: 0 });
    expect(parseChord('Shift+Tab')).toMatchObject({ key: 'Tab', modifiers: 8 });
    const selectAll = parseChord('Control+a');
    expect(selectAll).toMatchObject({ code: 'KeyA', modifiers: 2, commands: ['selectAll'] });
    expect(selectAll.text).toBeUndefined();
    expect(parseChord('cmd+c')).toMatchObject({ modifiers: 4, commands: ['copy'] });
  });

  it('rejects what it does not know', () => {
    expect(() => parseChord('Hyper+a')).toThrow(/modifier/);
    expect(() => parseChord('Banana')).toThrow(/key name/);
  });
});

describe('parseKeys', () => {
  it('splits sequences and limits their length', () => {
    expect(parseKeys('Tab Tab Enter').map((k) => k.key)).toEqual(['Tab', 'Tab', 'Enter']);
    expect(() => parseKeys('  ')).toThrow(/empty/);
    expect(() => parseKeys(Array(21).fill('a').join(' '))).toThrow(/at most 20/);
  });
});

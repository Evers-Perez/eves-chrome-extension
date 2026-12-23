import { describe, expect, it } from 'vitest';
import { plural } from '../../../src/tools/plural.ts';

describe('plural', () => {
  it('gives the count with the word that goes with it', () => {
    expect(plural(0, 'message', 'messages')).toBe('0 messages');
    expect(plural(1, 'message', 'messages')).toBe('1 message');
    expect(plural(2, 'message', 'messages')).toBe('2 messages');
  });

  it('takes a part of one as more than one', () => {
    expect(plural(0.5, 'screen', 'screens')).toBe('0.5 screens');
    expect(plural(1.5, 'screen', 'screens')).toBe('1.5 screens');
  });
});

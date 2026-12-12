import { describe, expect, it } from 'vitest';
import { formatValue, toExpression } from '../../../src/tools/javascript.ts';

describe('toExpression', () => {
  it('leaves expressions alone and wraps code that returns', () => {
    expect(toExpression('document.title')).toBe('document.title');
    expect(toExpression('const a = 1;\nreturn a + 1;')).toBe(
      '(async () => {\nconst a = 1;\nreturn a + 1;\n})()',
    );
  });
});

describe('formatValue', () => {
  it('formats values for the model', () => {
    expect(formatValue({ type: 'undefined' })).toBe('undefined');
    expect(formatValue({ type: 'string', value: 'hi' })).toBe('hi');
    expect(formatValue({ type: 'object', value: { a: [1] } })).toBe('{\n  "a": [\n    1\n  ]\n}');
    expect(formatValue({ type: 'number', unserializableValue: 'NaN' })).toBe('NaN');
    expect(formatValue({ type: 'string', value: 'x'.repeat(10_005) })).toMatch(/5 more characters/);
  });
});

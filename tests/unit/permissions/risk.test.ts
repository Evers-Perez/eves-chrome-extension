import { describe, expect, it } from 'vitest';
import { riskOf } from '../../../src/permissions/risk.ts';

describe('the reason for asking about a password field', () => {
  const reason = (name: string) =>
    riskOf({
      tool: 'type',
      url: 'https://shop.test/',
      target: { role: 'textbox', name, inputType: 'password' },
    });

  it('quotes the name of the field', () => {
    expect(reason('Your secret')).toBe('enters sensitive information into "Your secret"');
  });

  it('has no quotes when the field has no name', () => {
    expect(reason('')).toBe('enters sensitive information into a password field');
  });
});

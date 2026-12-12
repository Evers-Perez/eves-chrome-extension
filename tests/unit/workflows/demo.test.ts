import { describe, expect, it } from 'vitest';
import {
  demoToPrompt,
  startPageOf,
  tidySteps,
  type DemoStep,
} from '../../../src/workflows/demo.ts';

const name = { role: 'textbox', name: 'Name' };
const steps: DemoStep[] = [
  { kind: 'navigate', url: 'https://shop.test/form', title: 'Order form' },
  { kind: 'navigate', url: 'https://shop.test/form', title: 'Order form' },
  { kind: 'type', target: name, value: 'A' },
  { kind: 'type', target: name, value: 'Ada' },
  { kind: 'select', target: { role: 'combobox', name: 'Size' }, value: 'Large' },
  { kind: 'check', target: { role: 'checkbox', name: 'Gift wrap' }, checked: true },
  { kind: 'type', target: { role: 'textbox', name: 'Password' }, value: '', secret: true },
  { kind: 'click', target: { role: 'button', name: 'Save' } },
  { kind: 'navigate', url: 'https://shop.test/done' },
  { kind: 'key', key: 'Enter', target: { role: 'textbox', name: '' } },
];

describe('tidySteps', () => {
  it('merges repeated page loads and edits of the same field', () => {
    const tidy = tidySteps(steps);
    expect(tidy.map((s) => s.kind)).toEqual([
      'navigate',
      'type',
      'select',
      'check',
      'type',
      'click',
      'navigate',
      'key',
    ]);
    expect(tidy[1]).toMatchObject({ value: 'Ada' });
  });
});

describe('demoToPrompt', () => {
  it('describes the steps after the start page, hiding passwords', () => {
    expect(startPageOf(steps)).toBe('https://shop.test/form');
    expect(demoToPrompt(steps)).toBe(
      [
        'Repeat this workflow, which I showed you step by step:',
        '1. Type "Ada" into the field "Name".',
        '2. Choose "Large" in the combobox "Size".',
        '3. Check the checkbox "Gift wrap".',
        '4. Enter my password in the field "Password" (ask me for it; do not guess).',
        '5. Click the button "Save".',
        '6. Go to https://shop.test/done.',
        '7. Press Enter in the field.',
        '',
        'Check that each step worked before the next. If a page looks different from what these steps expect, stop and tell me what you see.',
      ].join('\n'),
    );
  });
});

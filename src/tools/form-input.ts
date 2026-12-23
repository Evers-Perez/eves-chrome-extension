import { setFormValue } from '../browser/page-actions.ts';
import { runInTab } from '../browser/scripting.ts';
import { authorizeCurrentTab } from './authorize.ts';
import { describeForPerson } from './targets.ts';
import { defineTool, stringArg, ToolError } from './types.ts';

export const formInput = defineTool<{ ref: string; value: string | boolean }>({
  name: 'form_input',
  description:
    'Set a form field directly: choose a select option (by its text), check or uncheck a checkbox or radio (true/false), or fill a text field. Faster than clicking and typing.',
  parameters: {
    type: 'object',
    properties: {
      ref: { type: 'string' },
      value: { type: ['string', 'boolean'] },
    },
    required: ['ref', 'value'],
  },
  readOnly: false,
  async run(args, ctx) {
    const ref = stringArg(args, 'ref')
      .trim()
      .replace(/^\[|\]$/g, '');
    const value = args.value;
    if (typeof value !== 'string' && typeof value !== 'boolean') {
      throw new ToolError('"value" must be a string or true/false.');
    }
    // Describe and authorize first; the value is only set once approved.
    const preview = await runInTab(ctx.tabs.currentTabId, setFormValue, [ref, value, true]);
    if (!preview.ok) throw new ToolError(preview.error);
    const label = `[${ref}] ${preview.info.name ? `"${preview.info.name}"` : preview.info.role}`;
    const shown = describeForPerson(preview.info);
    const { inputType } = preview.info;
    // A box is set to what the prompt said, also when the model sent a word.
    const toSet = inputType === 'checkbox' || inputType === 'radio' ? meansChecked(value) : value;
    await authorizeCurrentTab(ctx, 'act', 'form_input', describeChange(shown, inputType, toSet), {
      target: {
        role: preview.info.role,
        name: preview.info.name,
        ...(inputType ? { inputType } : {}),
      },
      ...(typeof value === 'string' ? { text: value } : {}),
    });
    const done = await runInTab(ctx.tabs.currentTabId, setFormValue, [ref, toSet, false]);
    if (!done.ok) throw new ToolError(done.error);
    return {
      text: `${label}: ${done.result}.`,
      summary: done.result === 'set' ? shown : `${shown} ${done.result}`,
    };
  },
});

/** Whether a value for a checkbox or radio button checks it. */
function meansChecked(value: string | boolean): boolean {
  return typeof value === 'boolean' ? value : !/^(false|no|off|0|unchecked)$/i.test(value);
}

function describeChange(
  shown: string,
  inputType: string | undefined,
  value: string | boolean,
): string {
  if (inputType === 'checkbox' || inputType === 'radio') {
    return `${value ? 'Check' : 'Uncheck'} ${shown}`;
  }
  if (inputType === 'password') return `Set ${shown} to (hidden)`;
  return `Set ${shown} to ${typeof value === 'boolean' ? String(value) : `"${value.slice(0, 60)}"`}`;
}

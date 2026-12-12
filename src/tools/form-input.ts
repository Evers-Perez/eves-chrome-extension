import { setFormValue } from '../browser/page-actions.ts';
import { runInTab } from '../browser/scripting.ts';
import { authorizeCurrentTab } from './authorize.ts';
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
    const shown = typeof value === 'boolean' ? String(value) : `"${value.slice(0, 60)}"`;
    // Describe and authorize first; the value is only set once approved.
    const preview = await runInTab(ctx.tabs.currentTabId, setFormValue, [ref, value, true]);
    if (!preview.ok) throw new ToolError(preview.error);
    const label = `[${ref}] ${preview.info.name ? `"${preview.info.name}"` : preview.info.role}`;
    const hidden = preview.info.inputType === 'password';
    await authorizeCurrentTab(
      ctx,
      'act',
      'form_input',
      `Set ${label} to ${hidden ? '(hidden)' : shown}`,
      {
        target: {
          role: preview.info.role,
          name: preview.info.name,
          ...(preview.info.inputType ? { inputType: preview.info.inputType } : {}),
        },
        ...(typeof value === 'string' ? { text: value } : {}),
      },
    );
    const done = await runInTab(ctx.tabs.currentTabId, setFormValue, [ref, value, false]);
    if (!done.ok) throw new ToolError(done.error);
    return { text: `${label}: ${done.result}.`, summary: `${label} ${done.result}` };
  },
});

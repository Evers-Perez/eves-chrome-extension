import { insertText } from '../browser/debugger.ts';
import { focusElement } from '../browser/page-actions.ts';
import { runInTab } from '../browser/scripting.ts';
import { authorizeCurrentTab } from './authorize.ts';
import { settle } from './targets.ts';
import { defineTool, stringArg, ToolError } from './types.ts';

export const type = defineTool<{ text: string; ref?: string; clear?: boolean }>({
  name: 'type',
  description:
    "Type text into a field. Give the field's ref to focus it first (otherwise types where the focus is). Set clear to replace what is already there. Use key for Enter, Tab and shortcuts.",
  parameters: {
    type: 'object',
    properties: {
      text: { type: 'string' },
      ref: { type: 'string', description: 'Field ref from read_page or find.' },
      clear: { type: 'boolean', description: 'Replace the current value.' },
    },
    required: ['text'],
  },
  readOnly: false,
  async run(args, ctx) {
    const text = typeof args.text === 'string' ? args.text : stringArg(args, 'text');
    if (text.length > 5000) throw new ToolError('Type at most 5000 characters at once.');
    const tabId = ctx.tabs.currentTabId;
    let label = 'the focused field';
    let target;
    if (typeof args.ref === 'string' && args.ref.trim()) {
      const ref = args.ref.trim().replace(/^\[|\]$/g, '');
      const focused = await runInTab(tabId, focusElement, [ref, args.clear === true]);
      if (!focused.ok) throw new ToolError(focused.error);
      target = {
        role: focused.info.role,
        name: focused.info.name,
        ...(focused.info.inputType ? { inputType: focused.info.inputType } : {}),
      };
      label = `[${ref}] ${focused.info.name ? `"${focused.info.name}"` : focused.info.role}`;
    }
    const shown = target?.inputType === 'password' ? '(hidden)' : `"${text.slice(0, 60)}"`;
    await authorizeCurrentTab(ctx, 'act', 'type', `Type ${shown} into ${label}`, {
      ...(target ? { target } : {}),
      text,
    });
    await insertText(tabId, text);
    return {
      text: `Typed ${String(text.length)} characters into ${label}. ${await settle(ctx)}`,
      summary: `${shown} → ${label}`,
    };
  },
});

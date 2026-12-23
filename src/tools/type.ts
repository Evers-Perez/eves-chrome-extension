import { insertText } from '../browser/debugger.ts';
import { focusedElement, focusElement, type ElementInfo } from '../browser/page-actions.ts';
import { runInTab } from '../browser/scripting.ts';
import { authorizeCurrentTab } from './authorize.ts';
import { describeForPerson, pageError, settle } from './targets.ts';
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
    let info: ElementInfo | null;
    if (typeof args.ref === 'string' && args.ref.trim()) {
      const ref = args.ref.trim().replace(/^\[|\]$/g, '');
      const focused = await runInTab(tabId, focusElement, [ref, args.clear === true]);
      if (!focused.ok) throw pageError(focused);
      info = focused.info;
      label = `[${ref}] ${info.name ? `"${info.name}"` : info.role}`;
    } else {
      // Describe whatever has focus, so the risk rules see password fields too.
      info = await runInTab(tabId, focusedElement, []);
      if (info) label = info.name ? `${info.role} "${info.name}"` : info.role;
    }
    const field = info ? describeForPerson(info) : 'the focused field';
    const target = info
      ? {
          role: info.role,
          name: info.name,
          ...(info.inputType ? { inputType: info.inputType } : {}),
        }
      : undefined;
    const typed = target?.inputType === 'password' ? '(hidden)' : `"${text.slice(0, 60)}"`;
    await authorizeCurrentTab(ctx, 'act', 'type', `Type ${typed} into ${field}`, {
      ...(target ? { target } : {}),
      text,
    });
    await insertText(tabId, text);
    return {
      text: `Typed ${String(text.length)} characters into ${label}. ${await settle(ctx)}`,
      summary: `${typed} → ${field}`,
    };
  },
});

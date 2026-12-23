import { cdp } from '../browser/debugger.ts';
import { parseKeys } from '../browser/keys.ts';
import { focusedElement } from '../browser/page-actions.ts';
import { runInTab } from '../browser/scripting.ts';
import { authorizeCurrentTab } from './authorize.ts';
import { describeForPerson, settle } from './targets.ts';
import { defineTool, stringArg } from './types.ts';

export const key = defineTool<{ keys: string }>({
  name: 'key',
  description:
    'Press keys in the current tab: one key ("Enter"), a shortcut ("Control+a"), or several separated by spaces ("Tab Tab Enter").',
  parameters: {
    type: 'object',
    properties: { keys: { type: 'string' } },
    required: ['keys'],
  },
  readOnly: false,
  async run(args, ctx) {
    const keys = stringArg(args, 'keys');
    const events = parseKeys(keys);
    const tabId = ctx.tabs.currentTabId;
    const focused = await runInTab(tabId, focusedElement, []);
    const where = focused ? ` in ${focused.role}${focused.name ? ` "${focused.name}"` : ''}` : '';
    const shownWhere = focused ? ` in ${describeForPerson(focused)}` : '';
    await authorizeCurrentTab(ctx, 'act', 'key', `Press ${keys}${shownWhere}`, {
      ...(focused
        ? {
            target: {
              role: focused.role,
              name: focused.name,
              ...(focused.inputType ? { inputType: focused.inputType } : {}),
            },
          }
        : {}),
    });
    for (const e of events) {
      const base = {
        key: e.key,
        code: e.code,
        windowsVirtualKeyCode: e.keyCode,
        modifiers: e.modifiers,
        ...(e.commands ? { commands: e.commands } : {}),
      };
      await cdp(tabId, 'Input.dispatchKeyEvent', {
        ...base,
        type: e.text ? 'keyDown' : 'rawKeyDown',
        ...(e.text ? { text: e.text, unmodifiedText: e.text } : {}),
      });
      await cdp(tabId, 'Input.dispatchKeyEvent', { ...base, type: 'keyUp' });
    }
    return { text: `Pressed ${keys}${where}. ${await settle(ctx)}` };
  },
});

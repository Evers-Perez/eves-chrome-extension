import { mouseClick, type MouseButton } from '../browser/debugger.ts';
import { authorizeCurrentTab } from './authorize.ts';
import { resolveTarget, settle, TARGET_PROPERTIES, toActionTarget } from './targets.ts';
import { defineTool } from './types.ts';

export const click = defineTool<{
  ref?: string;
  coordinate?: [number, number];
  button?: MouseButton;
  double?: boolean;
}>({
  name: 'click',
  description:
    'Click an element by ref (preferred) or at a screenshot coordinate. Set double for a double click, or button "right" for a context menu.',
  parameters: {
    type: 'object',
    properties: {
      ...TARGET_PROPERTIES,
      button: { type: 'string', enum: ['left', 'right', 'middle'] },
      double: { type: 'boolean' },
    },
  },
  readOnly: false,
  async run(args, ctx) {
    const target = await resolveTarget(ctx, args);
    const target_ = toActionTarget(target);
    await authorizeCurrentTab(ctx, 'act', 'click', `Click ${target.shown}`, {
      ...(target_ ? { target: target_ } : {}),
    });
    const button = args.button === 'right' || args.button === 'middle' ? args.button : 'left';
    await mouseClick(ctx.tabs.currentTabId, target.x, target.y, button, args.double ? 2 : 1);
    return {
      text: `Clicked ${target.label}. ${await settle(ctx)}`,
      summary: target.shown,
    };
  },
});

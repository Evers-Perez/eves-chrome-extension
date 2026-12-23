import { mouseDrag } from '../browser/debugger.ts';
import { authorizeCurrentTab } from './authorize.ts';
import { resolveTarget, settle, toActionTarget } from './targets.ts';
import { defineTool } from './types.ts';

export const drag = defineTool<{
  from_ref?: string;
  from_coordinate?: [number, number];
  to_ref?: string;
  to_coordinate?: [number, number];
}>({
  name: 'drag',
  description:
    'Drag from one element or coordinate to another (sliders, sortable lists, drag-and-drop).',
  parameters: {
    type: 'object',
    properties: {
      from_ref: { type: 'string' },
      from_coordinate: { type: 'array', items: { type: 'number' } },
      to_ref: { type: 'string' },
      to_coordinate: { type: 'array', items: { type: 'number' } },
    },
  },
  readOnly: false,
  async run(args, ctx) {
    const from = await resolveTarget(ctx, { ref: args.from_ref, coordinate: args.from_coordinate });
    const to = await resolveTarget(ctx, { ref: args.to_ref, coordinate: args.to_coordinate });
    const target = toActionTarget(from);
    await authorizeCurrentTab(ctx, 'act', 'drag', `Drag ${from.shown} to ${to.shown}`, {
      ...(target ? { target } : {}),
    });
    await mouseDrag(ctx.tabs.currentTabId, from, to);
    return {
      text: `Dragged ${from.label} to ${to.label}. ${await settle(ctx)}`,
      summary: `${from.shown} → ${to.shown}`,
    };
  },
});

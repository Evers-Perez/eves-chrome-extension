import { mouseMove } from '../browser/debugger.ts';
import { authorizeCurrentTab } from './authorize.ts';
import { resolveTarget, TARGET_PROPERTIES } from './targets.ts';
import { defineTool } from './types.ts';

export const hover = defineTool<{ ref?: string; coordinate?: [number, number] }>({
  name: 'hover',
  description: 'Move the mouse over an element, for menus and tooltips that open on hover.',
  parameters: { type: 'object', properties: { ...TARGET_PROPERTIES } },
  // Hovering only reveals things; it counts as reading.
  readOnly: true,
  async run(args, ctx) {
    await authorizeCurrentTab(ctx, 'read', 'hover', 'Hover');
    const target = await resolveTarget(ctx, args);
    await mouseMove(ctx.tabs.currentTabId, target.x, target.y);
    await new Promise((r) => setTimeout(r, 300));
    return { text: `Hovering over ${target.label}.`, summary: target.label };
  },
});

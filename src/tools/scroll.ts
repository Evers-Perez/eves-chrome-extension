import { mouseWheel } from '../browser/debugger.ts';
import { viewportInfo } from '../browser/page-actions.ts';
import { runInTab } from '../browser/scripting.ts';
import { authorizeCurrentTab } from './authorize.ts';
import { plural } from './plural.ts';
import { resolveTarget, TARGET_PROPERTIES } from './targets.ts';
import { defineTool, ToolError } from './types.ts';

const DIRECTIONS = ['up', 'down', 'left', 'right'] as const;
type Direction = (typeof DIRECTIONS)[number];

export const scroll = defineTool<{
  direction: Direction;
  amount?: number;
  ref?: string;
  coordinate?: [number, number];
}>({
  name: 'scroll',
  description:
    'Scroll the page (or the scrollable area under a ref or coordinate). amount is in screens; default 1.',
  parameters: {
    type: 'object',
    properties: {
      direction: { type: 'string', enum: [...DIRECTIONS] },
      amount: { type: 'number', description: 'Screens to scroll, e.g. 0.5 or 2.' },
      ...TARGET_PROPERTIES,
    },
    required: ['direction'],
  },
  // Scrolling changes nothing on the site, so it counts as reading.
  readOnly: true,
  async run(args, ctx) {
    if (!DIRECTIONS.includes(args.direction)) {
      throw new ToolError('direction must be up, down, left or right.');
    }
    await authorizeCurrentTab(ctx, 'read', 'scroll', `Scroll ${args.direction}`);
    const tabId = ctx.tabs.currentTabId;
    const vp = await runInTab(tabId, viewportInfo, []);
    const at =
      args.ref !== undefined || args.coordinate !== undefined
        ? await resolveTarget(ctx, args)
        : { x: vp.width / 2, y: vp.height / 2 };
    const amount = Math.min(
      Math.max(typeof args.amount === 'number' && args.amount > 0 ? args.amount : 1, 0.1),
      10,
    );
    const vertical = args.direction === 'up' || args.direction === 'down';
    const distance = (vertical ? vp.height : vp.width) * amount * 0.8;
    const sign = args.direction === 'up' || args.direction === 'left' ? -1 : 1;
    await mouseWheel(
      tabId,
      at.x,
      at.y,
      vertical ? 0 : sign * distance,
      vertical ? sign * distance : 0,
    );
    await new Promise((r) => setTimeout(r, 300));
    return {
      text: `Scrolled ${args.direction} by ${String(amount)} screen(s). Call read_page or screenshot to see what is visible now.`,
      summary: plural(amount, 'screen', 'screens'),
    };
  },
});

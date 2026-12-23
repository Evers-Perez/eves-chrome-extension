import { buildPageMap, formatPageMap, type PageMapFilter } from '../browser/page-map.ts';
import { runInTab } from '../browser/scripting.ts';
import { authorizeCurrentTab } from './authorize.ts';
import { plural } from './plural.ts';
import { defineTool } from './types.ts';

export const READ_PAGE_MAX_CHARS = 12_000;

export const readPage = defineTool<{ filter?: PageMapFilter }>({
  name: 'read_page',
  description:
    'Outline of the current page: headings, and interactive elements (links, buttons, inputs) each with a ref like [e12] that other tools use. filter "interactive" (default) lists only those; "all" adds text blocks and images.',
  parameters: {
    type: 'object',
    properties: {
      filter: {
        type: 'string',
        enum: ['interactive', 'all'],
        description: 'Which elements to include. Default: interactive.',
      },
    },
  },
  readOnly: true,
  async run(args, ctx) {
    await authorizeCurrentTab(ctx, 'read', 'read_page', 'Read the page');
    // Models sometimes send other values; anything but "all" means the default.
    const filter: PageMapFilter =
      (args.filter as string | undefined) === 'all' ? 'all' : 'interactive';
    const map = await runInTab(ctx.tabs.currentTabId, buildPageMap, [
      { filter, maxChars: READ_PAGE_MAX_CHARS },
    ]);
    return {
      text: formatPageMap(map),
      summary: `${plural(map.lines.length, 'element', 'elements')} on ${map.title || map.url}`,
    };
  },
});

import { buildPageMap, searchLines } from '../browser/page-map.ts';
import { runInTab } from '../browser/scripting.ts';
import { authorizeCurrentTab } from './authorize.ts';
import { plural } from './plural.ts';
import { defineTool, stringArg } from './types.ts';

export const find = defineTool<{ query: string }>({
  name: 'find',
  description:
    'Search the current page for elements or text matching a few words (for example "search box" or "add to cart"). Returns matching lines of the page outline with their refs.',
  parameters: {
    type: 'object',
    properties: {
      query: { type: 'string', description: 'Words to look for.' },
    },
    required: ['query'],
  },
  readOnly: true,
  async run(args, ctx) {
    await authorizeCurrentTab(ctx, 'read', 'find', 'Search the page');
    const query = stringArg(args, 'query');
    const map = await runInTab(ctx.tabs.currentTabId, buildPageMap, [
      { filter: 'all', maxChars: 200_000 },
    ]);
    const matches = searchLines(map.lines, query);
    if (matches.length === 0) {
      return {
        text: `Nothing on the page matched "${query}". Try other words, read_page, or scroll.`,
        summary: 'No matches',
      };
    }
    return {
      text: `Matches for "${query}" on ${map.url}:\n${matches.join('\n')}`,
      summary: plural(matches.length, 'match', 'matches'),
    };
  },
});

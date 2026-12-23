import { extractPageText } from '../browser/page-text.ts';
import { runInTab } from '../browser/scripting.ts';
import { authorizeCurrentTab } from './authorize.ts';
import { plural } from './plural.ts';
import { defineTool } from './types.ts';

export const GET_PAGE_TEXT_MAX_CHARS = 20_000;

export const getPageText = defineTool<Record<string, never>>({
  name: 'get_page_text',
  description:
    'The readable text of the current page (the main article when there is one), for reading content rather than finding controls.',
  parameters: { type: 'object', properties: {} },
  readOnly: true,
  async run(_args, ctx) {
    await authorizeCurrentTab(ctx, 'read', 'get_page_text', 'Read the page text');
    const page = await runInTab(ctx.tabs.currentTabId, extractPageText, []);
    const truncated = page.text.length > GET_PAGE_TEXT_MAX_CHARS;
    const text = truncated ? page.text.slice(0, GET_PAGE_TEXT_MAX_CHARS) : page.text;
    return {
      text: `Page: ${page.title}\nURL: ${page.url}\n\n${text || '(no text)'}${truncated ? '\n[Text cut to fit.]' : ''}`,
      summary: `${plural(text.length, 'character', 'characters')} from ${page.title || page.url}`,
    };
  },
});

import { browser } from 'wxt/browser';
import { waitForLoad } from '../browser/agent-tabs.ts';
import { defineTool, stringArg, ToolError } from './types.ts';

/** Accepts "example.com" as well as full URLs; refuses non-web schemes. */
export function normalizeUrl(input: string): string {
  const trimmed = input.trim();
  const withScheme = /^[a-z][a-z0-9+.-]*:/i.test(trimmed) ? trimmed : `https://${trimmed}`;
  let url: URL;
  try {
    url = new URL(withScheme);
  } catch {
    throw new ToolError(`"${input}" is not a valid URL.`);
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new ToolError('Only http and https URLs can be opened.');
  }
  return url.href;
}

export const navigate = defineTool<{ url: string }>({
  name: 'navigate',
  description:
    'Go to a URL in the current tab, or pass "back" or "forward" to move through its history. Waits for the page to load.',
  parameters: {
    type: 'object',
    properties: {
      url: { type: 'string', description: 'A URL, or "back" or "forward".' },
    },
    required: ['url'],
  },
  readOnly: false,
  async run(args, ctx) {
    const target = stringArg(args, 'url');
    const tabId = ctx.tabs.currentTabId;
    if (target === 'back') await browser.tabs.goBack(tabId);
    else if (target === 'forward') await browser.tabs.goForward(tabId);
    else await browser.tabs.update(tabId, { url: normalizeUrl(target) });
    // Let the navigation start before waiting for it to finish.
    await new Promise((r) => setTimeout(r, 100));
    await waitForLoad(tabId, ctx.signal);
    const tab = await browser.tabs.get(tabId);
    return {
      text: `Now on: ${tab.title ?? ''}\nURL: ${tab.url ?? ''}\nUse read_page or get_page_text to see it.`,
      summary: tab.url ?? '',
    };
  },
});

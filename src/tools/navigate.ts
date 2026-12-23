import { browser } from 'wxt/browser';
import { waitForLoad } from '../browser/agent-tabs.ts';
import { defineTool, stringArg, ToolError } from './types.ts';

/**
 * Accepts full URLs, bare hosts ("example.com") and, given the current page's
 * URL, relative links ("/about", "../next"). Refuses non-web schemes.
 */
export function normalizeUrl(input: string, base?: string): string {
  const trimmed = input.trim();
  const relative = /^(\/|\.\.?\/|\?|#)/.test(trimmed);
  let url: URL;
  try {
    if (relative) {
      if (!base || !/^https?:/.test(base)) throw new Error('no base');
      url = new URL(trimmed, base);
    } else {
      url = new URL(/^[a-z][a-z0-9+.-]*:/i.test(trimmed) ? trimmed : `https://${trimmed}`);
    }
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
      url: {
        type: 'string',
        description:
          'A URL (a path like /about is resolved against the current page), or "back" or "forward".',
      },
    },
    required: ['url'],
  },
  readOnly: false,
  async run(args, ctx) {
    const target = stringArg(args, 'url');
    const tabId = ctx.tabs.currentTabId;
    let asked: string | undefined;
    if (target === 'back') await browser.tabs.goBack(tabId);
    else if (target === 'forward') await browser.tabs.goForward(tabId);
    else {
      const current = await browser.tabs.get(tabId);
      const url = normalizeUrl(target, current.url);
      await ctx.authorize({ kind: 'navigate', tool: 'navigate', url, description: `Go to ${url}` });
      await browser.tabs.update(tabId, { url });
      asked = url;
    }
    // Let the navigation start before waiting for it to finish.
    await new Promise((r) => setTimeout(r, 100));
    await waitForLoad(tabId, ctx.signal);
    const tab = await browser.tabs.get(tabId);
    return {
      text: `Now on: ${tab.title ?? ''}\nURL: ${tab.url ?? ''}\nUse read_page or get_page_text to see it.`,
      // The step's title has the address asked for, so only another one is news.
      ...(tab.url && tab.url !== asked ? { summary: tab.url } : {}),
    };
  },
});

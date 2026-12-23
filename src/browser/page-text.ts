// Reads the readable text of the tab the user is looking at, for
// "Ask about this page".
import { browser, type Browser } from 'wxt/browser';
import type { PageContext } from '../agent/conversation.ts';

export class PageReadError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PageReadError';
  }
}

function isWebUrl(url: string | undefined): boolean {
  return !!url && /^https?:\/\//.test(url);
}

/**
 * The tab the user is looking at. The side panel is not a tab, so this is the
 * active tab of the focused window. When the panel page itself is open in a
 * tab (as in tests), the most recently used web tab is taken instead.
 */
export async function getTargetTab(): Promise<Browser.tabs.Tab | undefined> {
  const [active] = await browser.tabs.query({ active: true, lastFocusedWindow: true });
  const ownPages = browser.runtime.getURL('/');
  if (active && !active.url?.startsWith(ownPages)) return active;
  const tabs = await browser.tabs.query({});
  return tabs.filter((t) => isWebUrl(t.url)).sort((a, b) => b.lastAccessed - a.lastAccessed)[0];
}

export interface Extracted {
  title: string;
  url: string;
  text: string;
  selection: string;
}

// Runs inside the page, so it must not reference anything outside itself.
export function extractPageText(): Extracted {
  const clean = (s: string) =>
    s
      .replace(/[ \t\u00a0]+/g, ' ')
      .replace(/ *\n */g, '\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
  const body = clean(document.body.innerText);
  const main = document.querySelector<HTMLElement>('main, article, [role="main"]');
  const mainText = main ? clean(main.innerText) : '';
  // Prefer the main content unless it holds only a small part of the page.
  const text = mainText.length > body.length * 0.3 ? mainText : body;
  const description =
    document.querySelector<HTMLMetaElement>('meta[name="description"]')?.content.trim() ?? '';
  return {
    title: document.title,
    url: location.href,
    text: description && !text.includes(description) ? `${description}\n\n${text}` : text,
    selection: clean(window.getSelection()?.toString() ?? ''),
  };
}

export function toPageContext(extracted: Extracted, budget: number): PageContext {
  let text = extracted.text;
  if (extracted.selection) {
    text = `Selected by the user:\n${extracted.selection}\n\nFull page:\n${text}`;
  }
  const truncated = text.length > budget;
  return {
    title: extracted.title,
    url: extracted.url,
    text: truncated ? text.slice(0, budget) : text,
    truncated,
  };
}

export async function readPage(tab: Browser.tabs.Tab, budget: number): Promise<PageContext> {
  if (tab.id === undefined || !isWebUrl(tab.url)) {
    throw new PageReadError("Eves can't read this page. Open a website and try again.");
  }
  let results;
  try {
    results = await browser.scripting.executeScript({
      target: { tabId: tab.id },
      func: extractPageText,
    });
  } catch (err) {
    const detail = err instanceof Error ? err.message : '';
    throw new PageReadError(
      `Eves couldn't read this page. Try again.${detail ? ` (${detail})` : ''}`,
    );
  }
  const result = results[0]?.result;
  if (!result) throw new PageReadError('Eves found no text on this page.');
  return toPageContext(result, budget);
}

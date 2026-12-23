// Runs a self-contained function in a tab and returns its result, with errors
// worded for the model.
import { browser } from 'wxt/browser';
import { TAB_CLOSED, ToolError } from '../tools/types.ts';

export async function runInTab<Args extends unknown[], Result>(
  tabId: number,
  func: (...args: Args) => Result,
  args: Args,
): Promise<Awaited<Result>> {
  const tab = await browser.tabs.get(tabId).catch(() => undefined);
  if (!tab) throw new ToolError(`Tab ${String(tabId)} no longer exists.`, TAB_CLOSED);
  if (!tab.url || !/^https?:|^file:/.test(tab.url)) {
    throw new ToolError(
      `This page (${tab.url ?? 'unknown'}) is a browser page that extensions cannot read. Navigate to a website first.`,
    );
  }
  let results;
  try {
    results = await browser.scripting.executeScript({
      target: { tabId },
      func: func as (...a: unknown[]) => unknown,
      args,
    });
  } catch (err) {
    throw new ToolError(
      `Could not read the page: ${err instanceof Error ? err.message : String(err)}`,
    );
  }
  const first = results[0];
  if (!first) throw new ToolError('The page did not respond.');
  return first.result as Awaited<Result>;
}

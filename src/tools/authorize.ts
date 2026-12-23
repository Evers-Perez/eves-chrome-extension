import { browser } from 'wxt/browser';
import type { AccessKind, AccessRequest } from '../permissions/gate.ts';
import { TAB_CLOSED, ToolError, type ToolContext } from './types.ts';

/** The URL of the agent's current tab. */
export async function currentUrl(ctx: ToolContext): Promise<string> {
  const tab = await browser.tabs.get(ctx.tabs.currentTabId).catch(() => undefined);
  if (!tab) {
    throw new ToolError(`Tab ${String(ctx.tabs.currentTabId)} no longer exists.`, TAB_CLOSED);
  }
  return tab.url ?? '';
}

/** Authorizes a tool on the agent's current tab and returns the tab's URL. */
export async function authorizeCurrentTab(
  ctx: ToolContext,
  kind: AccessKind,
  tool: string,
  description: string,
  extra: Pick<AccessRequest, 'target' | 'text'> = {},
): Promise<string> {
  const url = await currentUrl(ctx);
  await ctx.authorize({ kind, tool, url, description, ...extra });
  return url;
}

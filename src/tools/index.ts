// The tools offered to the agent, in the order the model sees them.
import { find } from './find.ts';
import { getPageText } from './get-page-text.ts';
import { navigate } from './navigate.ts';
import { readPage } from './read-page.ts';
import { screenshot, zoom } from './screenshot.ts';
import { switchTab, tabsContext, tabsCreate } from './tabs.ts';
import type { Tool } from './types.ts';

export const ALL_TOOLS: Tool<never>[] = [
  readPage,
  find,
  getPageText,
  screenshot,
  zoom,
  navigate,
  tabsContext,
  tabsCreate,
  switchTab,
] as Tool<never>[];

export function toolsFor(options: { vision: boolean }): Tool<never>[] {
  return ALL_TOOLS.filter((t) => options.vision || !t.needsVision);
}

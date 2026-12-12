// The tools offered to the agent, in the order the model sees them.
import { batch } from './batch.ts';
import { click } from './click.ts';
import { readConsole, readNetwork } from './devtools.ts';
import { drag } from './drag.ts';
import { find } from './find.ts';
import { formInput } from './form-input.ts';
import { gifRecording } from './gif.ts';
import { getPageText } from './get-page-text.ts';
import { hover } from './hover.ts';
import { javascript } from './javascript.ts';
import { key } from './key.ts';
import { navigate } from './navigate.ts';
import { proposePlan } from './propose-plan.ts';
import { readPage } from './read-page.ts';
import { resizeWindow } from './resize-window.ts';
import { screenshot, zoom } from './screenshot.ts';
import { scroll } from './scroll.ts';
import { switchTab, tabsContext, tabsCreate } from './tabs.ts';
import { type } from './type.ts';
import { uploadFile } from './upload.ts';
import type { Tool } from './types.ts';

export const ALL_TOOLS: Tool<never>[] = [
  readPage,
  find,
  getPageText,
  screenshot,
  zoom,
  click,
  type,
  formInput,
  key,
  scroll,
  hover,
  drag,
  uploadFile,
  navigate,
  readConsole,
  readNetwork,
  tabsContext,
  tabsCreate,
  switchTab,
  resizeWindow,
  gifRecording,
  batch,
] as Tool<never>[];

export function toolsFor(options: {
  vision: boolean;
  plan?: boolean;
  javascript?: boolean;
}): Tool<never>[] {
  const tools = ALL_TOOLS.filter((t) => options.vision || !t.needsVision);
  if (options.javascript) tools.push(javascript);
  return options.plan ? [proposePlan, ...tools] : tools;
}

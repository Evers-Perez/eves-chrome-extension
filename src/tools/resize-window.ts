import { browser } from 'wxt/browser';
import { viewportInfo } from '../browser/page-actions.ts';
import { runInTab } from '../browser/scripting.ts';
import { defineTool, numberArg, TAB_CLOSED, ToolError } from './types.ts';

export const resizeWindow = defineTool<{ width: number; height: number }>({
  name: 'resize_window',
  description:
    "Resize the agent's browser window, e.g. to check a page at phone (390x844) or tablet (820x1180) sizes. Sizes are of the whole window, in pixels.",
  parameters: {
    type: 'object',
    properties: { width: { type: 'number' }, height: { type: 'number' } },
    required: ['width', 'height'],
  },
  readOnly: true,
  async run(args, ctx) {
    const width = Math.round(numberArg(args, 'width'));
    const height = Math.round(numberArg(args, 'height'));
    if (width < 320 || height < 240 || width > 4000 || height > 3000) {
      throw new ToolError('Use a size between 320x240 and 4000x3000.');
    }
    const tab = await browser.tabs.get(ctx.tabs.currentTabId).catch(() => undefined);
    if (!tab) throw new ToolError('The tab no longer exists.', TAB_CLOSED);
    await browser.windows.update(tab.windowId, { state: 'normal', width, height });
    await new Promise((r) => setTimeout(r, 300));
    const vp = await runInTab(ctx.tabs.currentTabId, viewportInfo, []).catch(() => null);
    const viewport = vp
      ? ` The page now has ${String(vp.width)}x${String(vp.height)} to draw in.`
      : '';
    return {
      text: `Resized the window to ${String(width)}x${String(height)}.${viewport}`,
      summary: `${String(width)}x${String(height)}`,
    };
  },
});

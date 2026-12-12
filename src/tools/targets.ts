// Shared by the action tools: find where an element (by ref) or a screenshot
// coordinate is on screen, and wait for the page to settle afterwards.
import { browser } from 'wxt/browser';
import { waitForLoad } from '../browser/agent-tabs.ts';
import { scaledSize } from '../browser/capture.ts';
import {
  elementAtPoint,
  locateElement,
  viewportInfo,
  type ElementInfo,
} from '../browser/page-actions.ts';
import { runInTab } from '../browser/scripting.ts';
import type { ActionTarget } from '../permissions/risk.ts';
import { ToolError, type ToolContext } from './types.ts';

export interface Target {
  /** Viewport position in CSS pixels, as the debugger expects. */
  x: number;
  y: number;
  info: ElementInfo | null;
  /** How the target is described to the user and the model. */
  label: string;
}

export const TARGET_PROPERTIES = {
  ref: { type: 'string', description: 'Element ref from read_page or find, like "e12".' },
  coordinate: {
    type: 'array',
    items: { type: 'number' },
    description: '[x, y] in the last screenshot, when there is no ref.',
  },
};

function describe(info: ElementInfo | null): string {
  if (!info) return 'the page';
  return info.name ? `${info.role} "${info.name}"` : info.role;
}

export function toActionTarget(target: Target): ActionTarget | undefined {
  if (!target.info) return undefined;
  return {
    role: target.info.role,
    name: target.info.name,
    ...(target.info.inputType ? { inputType: target.info.inputType } : {}),
  };
}

export async function resolveTarget(
  ctx: ToolContext,
  args: { ref?: unknown; coordinate?: unknown },
): Promise<Target> {
  const tabId = ctx.tabs.currentTabId;
  if (typeof args.ref === 'string' && args.ref.trim()) {
    const ref = args.ref.trim().replace(/^\[|\]$/g, '');
    const found = await runInTab(tabId, locateElement, [ref]);
    if (!found.ok) throw new ToolError(found.error);
    const { x, y, ok: _ok, inViewport: _v, ...info } = found;
    return { x, y, info, label: `[${ref}] ${describe(info)}` };
  }
  if (Array.isArray(args.coordinate) && args.coordinate.length === 2) {
    const [sx, sy] = args.coordinate.map(Number);
    if (sx === undefined || sy === undefined || !Number.isFinite(sx) || !Number.isFinite(sy)) {
      throw new ToolError('"coordinate" must be two numbers, [x, y].');
    }
    // Screenshots are scaled; convert back to CSS pixels.
    const vp = await runInTab(tabId, viewportInfo, []);
    const shot = scaledSize(Math.round(vp.width * vp.dpr), Math.round(vp.height * vp.dpr));
    const scale = vp.width / shot.width;
    const x = Math.round(sx * scale);
    const y = Math.round(sy * scale);
    if (x < 0 || y < 0 || x > vp.width || y > vp.height) {
      throw new ToolError(
        `(${String(sx)}, ${String(sy)}) is outside the screenshot (${String(shot.width)}x${String(shot.height)}).`,
      );
    }
    const info = await runInTab(tabId, elementAtPoint, [x, y]);
    return { x, y, info, label: `${describe(info)} at (${String(sx)}, ${String(sy)})` };
  }
  throw new ToolError('Give either "ref" (from read_page or find) or "coordinate" [x, y].');
}

/** Waits for any navigation an action started, then describes the page. */
export async function settle(ctx: ToolContext): Promise<string> {
  const tabId = ctx.tabs.currentTabId;
  await new Promise((r) => setTimeout(r, 400));
  const tab = await browser.tabs.get(tabId).catch(() => undefined);
  if (tab?.status === 'loading') await waitForLoad(tabId, ctx.signal);
  const now = await browser.tabs.get(tabId).catch(() => undefined);
  return now ? `Page: ${now.title ?? ''} (${now.url ?? ''})` : 'The tab was closed.';
}

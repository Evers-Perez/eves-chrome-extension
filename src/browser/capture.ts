// Screenshots of the agent's tab, scaled down to save the model's context.
//
// A tab on screen is captured with tabs.captureVisibleTab, which needs no
// debugger (and so no "started debugging this browser" bar). A tab the user
// isn't looking at is captured through the debugger (Page.captureScreenshot),
// so the user can keep working in another tab. If that fails, the tab is
// brought forward for a moment and the user's tab is given back.
import { browser } from 'wxt/browser';
import { TAB_CLOSED, ToolError } from '../tools/types.ts';
import { cdp } from './debugger.ts';

/** How long to wait for the debugger's screenshot of a hidden tab. */
const HIDDEN_CAPTURE_TIMEOUT_MS = 3000;

/** Screenshots are scaled to at most this width. */
export const SCREENSHOT_MAX_WIDTH = 1024;

export interface Capture {
  dataUrl: string;
  width: number;
  height: number;
}

/** A rectangle in screenshot coordinates (as the model saw them). */
export interface Region {
  x: number;
  y: number;
  width: number;
  height: number;
}

// Chrome allows about two captureVisibleTab calls per second.
const CAPTURE_INTERVAL_MS = 550;
let nextCaptureAt = 0;

async function waitForCaptureSlot(): Promise<void> {
  const now = Date.now();
  const at = Math.max(now, nextCaptureAt);
  nextCaptureAt = at + CAPTURE_INTERVAL_MS;
  if (at > now) await new Promise((r) => setTimeout(r, at - now));
}

/** Captures a tab that isn't in front, without showing it. Null if it can't. */
async function captureHidden(tabId: number): Promise<string | null> {
  const timeout = new Promise<null>((resolve) =>
    setTimeout(() => {
      resolve(null);
    }, HIDDEN_CAPTURE_TIMEOUT_MS),
  );
  const shot = cdp<{ data: string }>(tabId, 'Page.captureScreenshot', { format: 'png' })
    .then((r) => `data:image/png;base64,${r.data}`)
    .catch(() => null);
  return Promise.race([shot, timeout]);
}

export async function captureBitmap(tabId: number): Promise<ImageBitmap> {
  const tab = await browser.tabs.get(tabId).catch(() => undefined);
  if (!tab) throw new ToolError(`Tab ${String(tabId)} no longer exists.`, TAB_CLOSED);
  if (!tab.active) {
    const hidden = await captureHidden(tabId);
    if (hidden) return createImageBitmap(await (await fetch(hidden)).blob());
  }
  // Only the visible tab can be captured. Bring the tab forward if needed,
  // then give the user back the tab they had open.
  await waitForCaptureSlot();
  let restore: number | undefined;
  let dataUrl: string;
  try {
    if (!tab.active) {
      const [previous] = await browser.tabs.query({ active: true, windowId: tab.windowId });
      restore = previous?.id;
      await browser.tabs.update(tabId, { active: true });
      // Give the tab a moment to paint.
      await new Promise((r) => setTimeout(r, 150));
    }
    dataUrl = await browser.tabs.captureVisibleTab(tab.windowId, { format: 'png' });
  } catch (err) {
    throw new ToolError(
      `Could not take a screenshot: ${err instanceof Error ? err.message : String(err)}`,
    );
  } finally {
    if (restore !== undefined) {
      await browser.tabs.update(restore, { active: true }).catch(() => undefined);
    }
  }
  const blob = await (await fetch(dataUrl)).blob();
  return createImageBitmap(blob);
}

async function toJpegDataUrl(canvas: OffscreenCanvas): Promise<string> {
  const blob = await canvas.convertToBlob({ type: 'image/jpeg', quality: 0.75 });
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return `data:image/jpeg;base64,${btoa(binary)}`;
}

/** The size a full screenshot is scaled to, given the captured size. */
export function scaledSize(width: number, height: number): { width: number; height: number } {
  const scale = Math.min(1, SCREENSHOT_MAX_WIDTH / width);
  return { width: Math.round(width * scale), height: Math.round(height * scale) };
}

export async function screenshot(tabId: number): Promise<Capture> {
  const bitmap = await captureBitmap(tabId);
  const size = scaledSize(bitmap.width, bitmap.height);
  const canvas = new OffscreenCanvas(size.width, size.height);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new ToolError('Could not draw the screenshot.');
  ctx.drawImage(bitmap, 0, 0, size.width, size.height);
  bitmap.close();
  return { dataUrl: await toJpegDataUrl(canvas), ...size };
}

/** Captures a region of the screen at higher detail. */
export async function zoom(tabId: number, region: Region): Promise<Capture> {
  const bitmap = await captureBitmap(tabId);
  const full = scaledSize(bitmap.width, bitmap.height);
  const ratio = bitmap.width / full.width;
  const sx = Math.max(0, Math.round(region.x * ratio));
  const sy = Math.max(0, Math.round(region.y * ratio));
  const sw = Math.min(bitmap.width - sx, Math.round(region.width * ratio));
  const sh = Math.min(bitmap.height - sy, Math.round(region.height * ratio));
  if (sw < 4 || sh < 4) {
    bitmap.close();
    throw new ToolError(
      `The region is outside the screenshot, which is ${String(full.width)}x${String(full.height)}.`,
    );
  }
  const scale = Math.min(SCREENSHOT_MAX_WIDTH / sw, SCREENSHOT_MAX_WIDTH / sh, 4);
  const width = Math.round(sw * scale);
  const height = Math.round(sh * scale);
  const canvas = new OffscreenCanvas(width, height);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new ToolError('Could not draw the screenshot.');
  ctx.drawImage(bitmap, sx, sy, sw, sh, 0, 0, width, height);
  bitmap.close();
  return { dataUrl: await toJpegDataUrl(canvas), width, height };
}

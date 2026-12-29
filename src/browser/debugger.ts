// Chrome DevTools Protocol sessions for the agent's tabs, used to send real
// mouse and keyboard input. While attached, Chrome shows a "started
// debugging this browser" bar; it cannot be hidden. Sessions are attached on
// the first action and detached when the run ends.
import { browser } from 'wxt/browser';
import { ToolError } from '../tools/types.ts';

const attached = new Set<number>();
const canceled = new Set<number>();

let listening = false;
const detachListeners = new Set<(tabId: number) => void>();
const eventListeners = new Set<(tabId: number, method: string, params: unknown) => void>();

/** Called whenever the debugger leaves a tab, for whatever reason. */
export function onDetached(listener: (tabId: number) => void): void {
  detachListeners.add(listener);
}

/** Called for every DevTools Protocol event from an attached tab. */
export function onCdpEvent(listener: (tabId: number, method: string, params: unknown) => void) {
  eventListeners.add(listener);
}

function notifyDetached(tabId: number): void {
  for (const listener of detachListeners) listener(tabId);
}

function listenForDetach(): void {
  if (listening) return;
  listening = true;
  browser.debugger.onDetach.addListener((source, reason) => {
    if (source.tabId === undefined) return;
    attached.delete(source.tabId);
    notifyDetached(source.tabId);
    // The user pressed Cancel on the debugging bar: respect it for this tab.
    if (reason === 'canceled_by_user') canceled.add(source.tabId);
  });
  browser.debugger.onEvent.addListener((source, method, params) => {
    if (source.tabId === undefined) return;
    for (const listener of eventListeners) listener(source.tabId, method, params);
  });
}

async function attach(tabId: number): Promise<void> {
  if (attached.has(tabId)) return;
  listenForDetach();
  if (canceled.has(tabId)) {
    throw new ToolError(
      'The user stopped the agent from controlling this tab (Cancel on the debugging bar). Ask them before continuing.',
    );
  }
  try {
    await browser.debugger.attach({ tabId }, '1.3');
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    // Another debugger (DevTools, another extension) may already be attached.
    if (!/already attached/i.test(message)) {
      throw new ToolError(`Could not take control of the tab: ${message}`);
    }
  }
  attached.add(tabId);
  // The tab may be in the background while the agent works there: let the
  // page behave as if it had focus, so focus-dependent widgets still work.
  await browser.debugger
    .sendCommand({ tabId }, 'Emulation.setFocusEmulationEnabled', { enabled: true })
    .catch(() => undefined);
}

export async function cdp<T = unknown>(
  tabId: number,
  method: string,
  params?: Record<string, unknown>,
): Promise<T> {
  await attach(tabId);
  try {
    return (await browser.debugger.sendCommand({ tabId }, method, params)) as T;
  } catch (err) {
    throw new ToolError(
      `The browser refused ${method}: ${err instanceof Error ? err.message : String(err)}`,
    );
  }
}

/** Detaches from the given tabs (or all), e.g. when a run ends. */
export async function detach(tabIds?: number[]): Promise<void> {
  const ids = tabIds ?? [...attached];
  await Promise.all(
    ids
      .filter((id) => attached.has(id))
      .map(async (tabId) => {
        attached.delete(tabId);
        notifyDetached(tabId);
        await browser.debugger.detach({ tabId }).catch(() => undefined);
      }),
  );
}

/**
 * Forgets a Cancel on the debugging bar for these tabs, when a new task that
 * can reach them starts. Other tabs keep theirs, so a task starting elsewhere
 * doesn't let the agent back into a tab the user cancelled it in.
 */
export function resetCanceled(tabIds: readonly number[]): void {
  for (const id of tabIds) canceled.delete(id);
}

/** Whether the user pressed Cancel on the debugging bar for this tab. */
export function isCanceled(tabId: number): boolean {
  return canceled.has(tabId);
}

export type MouseButton = 'left' | 'right' | 'middle';

export async function mouseMove(tabId: number, x: number, y: number): Promise<void> {
  await cdp(tabId, 'Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
}

export async function mouseClick(
  tabId: number,
  x: number,
  y: number,
  button: MouseButton = 'left',
  clickCount = 1,
): Promise<void> {
  await mouseMove(tabId, x, y);
  for (let count = 1; count <= clickCount; count++) {
    const params = { x, y, button, clickCount: count, buttons: 0 };
    await cdp(tabId, 'Input.dispatchMouseEvent', { ...params, type: 'mousePressed' });
    await cdp(tabId, 'Input.dispatchMouseEvent', { ...params, type: 'mouseReleased' });
  }
}

export async function mouseWheel(
  tabId: number,
  x: number,
  y: number,
  deltaX: number,
  deltaY: number,
): Promise<void> {
  await cdp(tabId, 'Input.dispatchMouseEvent', { type: 'mouseWheel', x, y, deltaX, deltaY });
}

export async function mouseDrag(
  tabId: number,
  from: { x: number; y: number },
  to: { x: number; y: number },
): Promise<void> {
  await mouseMove(tabId, from.x, from.y);
  await cdp(tabId, 'Input.dispatchMouseEvent', {
    type: 'mousePressed',
    x: from.x,
    y: from.y,
    button: 'left',
    buttons: 1,
    clickCount: 1,
  });
  const steps = 8;
  for (let i = 1; i <= steps; i++) {
    await cdp(tabId, 'Input.dispatchMouseEvent', {
      type: 'mouseMoved',
      x: from.x + ((to.x - from.x) * i) / steps,
      y: from.y + ((to.y - from.y) * i) / steps,
      button: 'left',
      buttons: 1,
    });
  }
  await cdp(tabId, 'Input.dispatchMouseEvent', {
    type: 'mouseReleased',
    x: to.x,
    y: to.y,
    button: 'left',
    buttons: 0,
    clickCount: 1,
  });
}

export async function insertText(tabId: number, text: string): Promise<void> {
  await cdp(tabId, 'Input.insertText', { text });
}

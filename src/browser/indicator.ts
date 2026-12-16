// A visible sign on the page that the agent is working there: a glowing
// border and a badge with a Stop button. Drawn in a shadow root so the
// page's styles cannot hide or restyle it, and it ignores the mouse except
// for the button.
import { browser } from 'wxt/browser';
import { runInTab } from './scripting.ts';

export const STOP_FROM_PAGE = 'eves.stopFromPage';

const WORKING = 'Eves is working in this tab';
const WORKING_AUTO = 'Eves is working in this tab without asking';

/** Injected: draws the indicator, or updates its label. Must be self-contained. */
export function drawIndicator(label: string, stopMessage: string): void {
  const id = '__eves-indicator';
  const existing = document.getElementById(id)?.shadowRoot?.querySelector('span');
  if (existing) {
    existing.textContent = label;
    return;
  }
  const host = document.createElement('div');
  host.id = id;
  host.style.cssText =
    'all: initial; position: fixed; inset: 0; z-index: 2147483647; pointer-events: none;';
  const root = host.attachShadow({ mode: 'open' });
  root.innerHTML = `
    <style>
      .frame { position: fixed; inset: 0; box-shadow: inset 0 0 0 3px #1f8a55, inset 0 0 24px rgba(31, 138, 85, 0.45); animation: pulse 2s ease-in-out infinite; }
      .badge { position: fixed; bottom: 16px; left: 50%; transform: translateX(-50%); display: flex; align-items: center; gap: 10px; padding: 6px 6px 6px 14px; border-radius: 999px; background: #012e1b; color: #fcefd3; font: 500 13px/1.2 system-ui, sans-serif; box-shadow: 0 4px 16px rgba(0,0,0,0.3); pointer-events: auto; }
      button { all: unset; cursor: pointer; padding: 4px 12px; border-radius: 999px; background: #fcefd3; color: #012e1b; font-weight: 600; }
      button:focus-visible { outline: 2px solid #f3d9a0; outline-offset: 2px; }
      @keyframes pulse { 50% { opacity: 0.55; } }
      @media (prefers-reduced-motion: reduce) { .frame { animation: none; } }
    </style>
    <div class="frame"></div>
    <div class="badge" role="status"><span></span><button type="button">Stop</button></div>`;
  const span = root.querySelector('span');
  if (span) span.textContent = label;
  root.querySelector('button')?.addEventListener('click', () => {
    void chrome.runtime.sendMessage({ type: stopMessage });
    host.remove();
  });
  document.documentElement.appendChild(host);
}

/** Injected: removes the indicator. */
export function removeIndicator(): void {
  document.getElementById('__eves-indicator')?.remove();
}

/** Tabs showing the indicator, and the run (or the bridge) that drew it. */
const shown = new Map<number, string>();

/**
 * owner: the run working in the tab, which the page's Stop button stops.
 * auto: the agent acts without asking (the panel's Ask / Auto switch is on Auto).
 */
export async function showIndicator(
  tabId: number,
  options: { owner: string; auto?: boolean },
): Promise<void> {
  try {
    await runInTab(tabId, drawIndicator, [options.auto ? WORKING_AUTO : WORKING, STOP_FROM_PAGE]);
    shown.set(tabId, options.owner);
  } catch {
    // Browser pages cannot be drawn on; the tab group still shows the run.
  }
}

/** Removes the indicator from these tabs. */
export async function hideIndicators(tabIds: readonly number[]): Promise<void> {
  const ids = tabIds.filter((id) => shown.has(id));
  for (const id of ids) shown.delete(id);
  await Promise.all(ids.map((id) => runInTab(id, removeIndicator, []).catch(() => undefined)));
}

/** The run whose indicator a tab shows. */
export function indicatorOwner(tabId: number): string | undefined {
  return shown.get(tabId);
}

/** Stops the run working in a tab when the user presses Stop on its page. */
export function listenForPageStop(stop: (owner: string) => void): void {
  browser.runtime.onMessage.addListener((message: unknown, sender) => {
    const type = (message as { type?: unknown } | null)?.type;
    if (type !== STOP_FROM_PAGE) return;
    // Only pages Eves drew on, from Eves' own injected script.
    if (sender.id !== browser.runtime.id || sender.tab?.id === undefined) return;
    const owner = shown.get(sender.tab.id);
    if (owner !== undefined) stop(owner);
  });
}

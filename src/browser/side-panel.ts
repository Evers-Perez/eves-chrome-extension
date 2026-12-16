// The side panel belongs to tabs, not the window: clicking the toolbar icon
// (or its keyboard shortcut) opens a panel for that tab only, on
// `sidepanel.html?tab=<id>`. Chrome then shows the panel on tabs that have
// one and hides it on the rest.
import { browser } from 'wxt/browser';

export function panelPath(tabId: number): string {
  return `sidepanel.html?tab=${String(tabId)}`;
}

/** Lets the panel open on a tab (for tabs a run opens), without opening it. */
export async function enablePanelOn(tabId: number): Promise<void> {
  await browser.sidePanel
    .setOptions({ tabId, path: panelPath(tabId), enabled: true })
    .catch(() => undefined);
}

/**
 * Opens the panel on a tab. sidePanel.open must run inside the user's
 * gesture, so call this before awaiting anything.
 */
export function openPanelOn(tabId: number): Promise<void> {
  void browser.sidePanel.setOptions({ tabId, path: panelPath(tabId), enabled: true });
  return browser.sidePanel.open({ tabId });
}

export function listenForPanelOpen(): void {
  // No panel for the whole window: only tabs Eves was opened on have one.
  void browser.sidePanel.setPanelBehavior({ openPanelOnActionClick: false });
  void browser.sidePanel.setOptions({ enabled: false });
  browser.action.onClicked.addListener((tab) => {
    if (tab.id !== undefined) openPanelOn(tab.id).catch(() => undefined);
  });
}

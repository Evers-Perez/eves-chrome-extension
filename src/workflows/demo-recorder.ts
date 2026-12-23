// Records a workflow the user demonstrates in one tab. The steps live in
// session storage, so a restarted background worker keeps them; the capture
// script is injected again after each page load in the tab.
import { browser } from 'wxt/browser';
import { storage } from 'wxt/utils/storage';
import { getTargetTab } from '../browser/page-text.ts';
import { captureDemo } from './demo-capture.ts';
import type { DemoStep } from './demo.ts';

export const DEMO_STEP = 'eves.demoStep';
export const DEMO_START = 'eves.demoStart';
export const DEMO_STOP = 'eves.demoStop';

/** A recording that cannot start, with text written for the person. */
class DemoError extends Error {}

export interface DemoRecording {
  tabId: number;
  title: string;
  steps: DemoStep[];
}

export const demoItem = storage.defineItem<DemoRecording | null>('session:demoRecording', {
  fallback: null,
});

const MAX_STEPS = 200;

// Steps arrive in quick bursts (a field's change, then the click that moved
// focus); every read-modify-write of the recording goes through one queue so
// none is lost.
let queue: Promise<unknown> = Promise.resolve();

function update(
  change: (current: DemoRecording | null) => DemoRecording | null | undefined,
): Promise<void> {
  const next = queue.then(async () => {
    const result = change(await demoItem.getValue());
    if (result !== undefined) await demoItem.setValue(result);
  });
  queue = next.catch(() => undefined);
  return next;
}

function addStep(step: DemoStep, tabId?: number): Promise<void> {
  return update((current) => {
    if (!current || current.steps.length >= MAX_STEPS) return undefined;
    if (tabId !== undefined && current.tabId !== tabId) return undefined;
    return { ...current, steps: [...current.steps, step] };
  });
}

async function inject(tabId: number): Promise<void> {
  await browser.scripting
    .executeScript({ target: { tabId }, func: captureDemo, args: [DEMO_STEP] })
    .catch(() => undefined);
}

/** Records in `tabId` (the panel's tab), or the tab the user is looking at. */
export async function startDemo(tabId?: number): Promise<DemoRecording> {
  const tab =
    tabId !== undefined
      ? await browser.tabs.get(tabId).catch(() => undefined)
      : await getTargetTab();
  if (tab?.id === undefined || !tab.url || !/^https?:/.test(tab.url)) {
    throw new DemoError(
      'Open the website where the shortcut starts, then press Record a shortcut.',
    );
  }
  const recording: DemoRecording = {
    tabId: tab.id,
    title: tab.title ?? tab.url,
    steps: [{ kind: 'navigate', url: tab.url, ...(tab.title ? { title: tab.title } : {}) }],
  };
  await update(() => recording);
  await inject(tab.id);
  return recording;
}

export async function stopDemo(): Promise<DemoStep[]> {
  let steps: DemoStep[] = [];
  await update((current) => {
    steps = current?.steps ?? [];
    return null;
  });
  return steps;
}

/** Why a recording did not start. Anything but a `DemoError` is wrapped. */
function startErrorText(err: unknown): string {
  if (err instanceof DemoError) return err.message;
  const detail = err instanceof Error ? err.message : String(err);
  return `Eves couldn't start recording. Try again. (${detail})`;
}

function isStep(value: unknown): value is DemoStep {
  const kind = (value as { kind?: unknown } | null)?.kind;
  return typeof kind === 'string' && ['click', 'type', 'select', 'check', 'key'].includes(kind);
}

export function listenForDemos(): void {
  browser.runtime.onMessage.addListener((message: unknown, sender, sendResponse) => {
    const m = message as { type?: unknown; step?: unknown; tabId?: unknown } | null;
    const fromExtensionPage =
      sender.id === browser.runtime.id && sender.url?.startsWith(browser.runtime.getURL('/'));
    if (m?.type === DEMO_STEP && sender.id === browser.runtime.id && sender.tab?.id !== undefined) {
      if (isStep(m.step)) void addStep(m.step, sender.tab.id);
      return;
    }
    if (m?.type === DEMO_START && fromExtensionPage) {
      startDemo(typeof m.tabId === 'number' ? m.tabId : undefined).then(
        (recording) => {
          sendResponse({ ok: true, recording });
        },
        (err: unknown) => {
          sendResponse({ ok: false, error: startErrorText(err) });
        },
      );
      return true;
    }
    if (m?.type === DEMO_STOP && fromExtensionPage) {
      void stopDemo().then((steps) => {
        sendResponse({ ok: true, steps });
      });
      return true;
    }
    return;
  });

  // Follow the recorded tab to new pages, including in-page navigation of
  // single-page apps (a URL change without a load).
  browser.tabs.onUpdated.addListener((tabId, change, tab) => {
    if (change.status !== 'complete' && change.url === undefined) return;
    if (!tab.url || !/^https?:/.test(tab.url)) return;
    const url = tab.url;
    void demoItem.getValue().then(async (current) => {
      if (current?.tabId !== tabId) return;
      await addStep({ kind: 'navigate', url, ...(tab.title ? { title: tab.title } : {}) }, tabId);
      if (change.status === 'complete') await inject(tabId);
    });
  });
  // Closing the tab ends the recording but keeps its steps for the user to save.
  browser.tabs.onRemoved.addListener((tabId) => {
    void update((current) => (current?.tabId === tabId ? { ...current, tabId: -1 } : undefined));
  });
}

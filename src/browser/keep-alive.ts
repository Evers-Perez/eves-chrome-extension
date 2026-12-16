// Keeps the service worker running while a reply or task is in progress.
//
// Chrome stops an extension's service worker after 30 seconds without
// extension events or API calls. A run with no panel open, waiting on a slow
// model call, can go that long; calling a cheap API every 20 seconds keeps
// the worker (and the run) alive until it ends.
import { browser } from 'wxt/browser';

const HEARTBEAT_MS = 20_000;

let holders = 0;
let timer: ReturnType<typeof setInterval> | undefined;

/** Keeps the worker alive until the returned function is called. */
export function holdWorker(): () => void {
  holders += 1;
  timer ??= setInterval(() => {
    void browser.runtime.getPlatformInfo().catch(() => undefined);
  }, HEARTBEAT_MS);
  let released = false;
  return () => {
    if (released) return;
    released = true;
    holders -= 1;
    if (holders === 0) {
      clearInterval(timer);
      timer = undefined;
    }
  };
}

/** How many replies or tasks are keeping the worker alive (for tests). */
export function workerHolds(): number {
  return holders;
}

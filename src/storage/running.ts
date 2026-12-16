// Tasks running now, for the panel's list of other tasks. The background
// writes it as runs start, wait for the user and end; panels watch it.
// Kept in chrome.storage.session, so it is empty after a browser restart,
// when no task can still be running.
import { storage } from 'wxt/utils/storage';

export interface RunningTask {
  id: string;
  /** Its tab group's title. */
  title: string;
  /** The tab it works in now. */
  tabId: number;
  status: 'working' | 'needs-you';
  /** The panel session it belongs to. */
  sessionKey?: string;
  conversationId?: string;
  startedAt: number;
}

const item = storage.defineItem<Record<string, RunningTask>>('session:runningTasks', {
  fallback: {},
});

// Read, change, write back, one change at a time.
let queue: Promise<unknown> = Promise.resolve();
function update(change: (all: Record<string, RunningTask>) => Record<string, RunningTask>) {
  const next = queue.then(async () => {
    await item.setValue(change(await item.getValue()));
  });
  queue = next.catch(() => undefined);
  return next;
}

export function addRunningTask(task: RunningTask): Promise<void> {
  return update((all) => ({ ...all, [task.id]: task }));
}

export function updateRunningTask(id: string, patch: Partial<RunningTask>): Promise<void> {
  return update((all) => {
    const task = all[id];
    return task ? { ...all, [id]: { ...task, ...patch } } : all;
  });
}

export function removeRunningTask(id: string): Promise<void> {
  return update((all) => Object.fromEntries(Object.entries(all).filter(([key]) => key !== id)));
}

export async function listRunningTasks(): Promise<RunningTask[]> {
  return Object.values(await item.getValue()).sort((a, b) => a.startedAt - b.startedAt);
}

export function watchRunningTasks(callback: (tasks: RunningTask[]) => void): () => void {
  return item.watch((all) => {
    callback(Object.values(all).sort((a, b) => a.startedAt - b.startedAt));
  });
}

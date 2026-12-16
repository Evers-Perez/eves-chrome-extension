// Signs of a run's state for a user who is looking at another tab: the run's
// tab group title (working, needs you, done, failed), the toolbar badge while
// any run waits for an answer, and whether the user is watching a run at all
// (to decide whether to send a notification).
import { browser, type Browser } from 'wxt/browser';

export type RunStatus = 'working' | 'needs-you' | 'done' | 'failed' | 'stopped';

const STATUS_LABELS: Record<RunStatus, string> = {
  working: '',
  'needs-you': 'needs you',
  done: 'done',
  failed: 'failed',
  stopped: 'stopped',
};

/** The group title for a run's state: "Eves", "Eves · needs you", "Eves · done"… */
export function groupTitle(base: string, status: RunStatus): string {
  const label = STATUS_LABELS[status];
  return label ? `${base} · ${label}` : base;
}

const NAME_LENGTH = 28;

// Openings that say nothing about the task.
const FILLER =
  /^(?:(?:hey|hi|ok(?:ay)?|so),?\s+)?(?:eves[,:]?\s+)?(?:(?:can|could|would|will) you\s+|please\s+|i(?:'d| would) like you to\s+|i want you to\s+|i need you to\s+)*(?:please\s+)?/i;

/**
 * The name of a task's tab group: the request itself, without filler such as
 * "Can you please", cut to fit: "Fix the signup form on…".
 */
export function taskGroupTitle(prompt: string): string {
  const line = prompt.replace(/\s+/g, ' ').trim();
  const core = line.replace(FILLER, '').replace(/[?.!\s]+$/, '');
  const text = core || line;
  if (!text) return 'Eves';
  const name = text.charAt(0).toUpperCase() + text.slice(1);
  if (name.length <= NAME_LENGTH) return name;
  const cut = name.slice(0, NAME_LENGTH);
  const space = cut.lastIndexOf(' ');
  return `${(space > NAME_LENGTH / 2 ? cut.slice(0, space) : cut).replace(/[,;:\s]+$/, '')}…`;
}

/** A tab group colour, as Chrome names it. */
export type GroupColor = `${Browser.tabGroups.Color}`;

const GROUP_COLORS: GroupColor[] = [
  'green',
  'blue',
  'purple',
  'cyan',
  'orange',
  'pink',
  'yellow',
  'red',
  'grey',
];

/** A group colour that no other running task uses, so runs look different. */
export function pickGroupColor(used: readonly string[]): GroupColor {
  return (
    GROUP_COLORS.find((c) => !used.includes(c)) ??
    GROUP_COLORS[used.length % GROUP_COLORS.length] ??
    'green'
  );
}

/** The tab the user is looking at: the active tab of the last focused window. */
export async function userTabId(): Promise<number | undefined> {
  const [tab] = await browser.tabs.query({ active: true, lastFocusedWindow: true });
  return tab?.id;
}

const waiting = new Set<string>();

/** Marks a run as waiting for the user, or not; the badge shows while any is. */
export async function setWaiting(runId: string, on: boolean): Promise<void> {
  if (on) waiting.add(runId);
  else waiting.delete(runId);
  const any = waiting.size > 0;
  await Promise.all([
    browser.action.setBadgeText({ text: any ? '!' : '' }),
    browser.action.setBadgeBackgroundColor({ color: '#d97706' }),
    browser.action.setTitle({
      title: any ? 'Eves: a task needs your answer' : 'Open Eves',
    }),
  ]).catch(() => undefined);
}

/** Whether the page in front is Eves's own panel page (opened in a tab). */
function isPanelPage(url: string | undefined): boolean {
  return !!url && url.startsWith(browser.runtime.getURL('/sidepanel.html'));
}

/**
 * Whether the user is watching a run: they are on one of its tabs with the
 * side panel open there (or on the panel page itself, opened in a tab).
 */
export async function isWatched(runTabs: readonly number[]): Promise<boolean> {
  const tabId = await userTabId();
  if (tabId === undefined) return false;
  const tab = await browser.tabs.get(tabId).catch(() => undefined);
  if (isPanelPage(tab?.url)) return true;
  if (!runTabs.includes(tabId)) return false;
  const panels = await browser.runtime
    .getContexts({ contextTypes: [browser.runtime.ContextType.SIDE_PANEL] })
    .catch(() => []);
  return panels.some(
    (c) =>
      new URL(c.documentUrl ?? '', 'chrome-extension://x/').searchParams.get('tab') ===
      String(tabId),
  );
}

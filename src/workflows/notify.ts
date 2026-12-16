// Desktop notifications for runs nobody is watching: approval requests (with
// Allow once / Deny buttons) and finished tasks. Clicking one shows the run's
// tab when it has one (and tries to open the panel there), or opens its
// conversation in a tab.
import { browser } from 'wxt/browser';
import type { ApprovalDecision, ApprovalRequest } from '../permissions/gate.ts';
import { openPanelOn } from '../browser/side-panel.ts';

const SEP = '|';

function icon(): string {
  return browser.runtime.getURL('/icon/128.png');
}

function clip(text: string, max: number): string {
  const flat = text.replace(/\s+/g, ' ').trim();
  return flat.length > max ? `${flat.slice(0, max - 1)}…` : flat;
}

/** The side panel page, opened in a tab on a saved conversation. */
export async function openConversation(conversationId: string): Promise<void> {
  await browser.tabs.create({
    url: browser.runtime.getURL(
      `/sidepanel.html?conversation=${encodeURIComponent(conversationId)}`,
    ),
  });
}

/** Brings a run's tab to the front. False if it is gone. */
async function showTab(tabId: number): Promise<boolean> {
  const tab = await browser.tabs.get(tabId).catch(() => undefined);
  if (tab?.id === undefined) return false;
  await browser.tabs.update(tab.id, { active: true });
  await browser.windows.update(tab.windowId, { focused: true });
  return true;
}

function approvalNoticeId(
  runId: string,
  approvalId: string,
  conversationId: string,
  tabId?: number,
): string {
  return ['approval', runId, approvalId, conversationId, tabId ?? ''].join(SEP);
}

/** `tabId`: the run's tab, shown when the notification is clicked. */
export async function notifyApproval(
  runId: string,
  conversationId: string,
  request: ApprovalRequest,
  tabId?: number,
): Promise<void> {
  const id = approvalNoticeId(runId, request.approvalId, conversationId, tabId);
  const message = request.plan
    ? request.plan.steps.map((s, i) => `${String(i + 1)}. ${s}`).join('\n')
    : `${request.description}${request.risk ? `\nThis ${request.risk}.` : ''}`;
  await browser.notifications
    .create(id, {
      type: 'basic',
      iconUrl: icon(),
      title: request.plan ? 'Eves: approve this plan?' : `Eves: allow on ${request.site}?`,
      message: clip(message, 300),
      buttons: [{ title: request.plan ? 'Approve plan' : 'Allow once' }, { title: 'Deny' }],
      requireInteraction: true,
      priority: 2,
    })
    .catch(() => undefined);
}

export async function clearApprovalNotice(
  runId: string,
  approvalId: string,
  conversationId: string,
  tabId?: number,
): Promise<void> {
  await browser.notifications
    .clear(approvalNoticeId(runId, approvalId, conversationId, tabId))
    .catch(() => undefined);
}

export async function notifyFinished(
  conversationId: string,
  title: string,
  text: string,
  tabId?: number,
): Promise<void> {
  await browser.notifications
    .create(['done', conversationId, tabId ?? ''].join(SEP), {
      type: 'basic',
      iconUrl: icon(),
      title: clip(title, 80),
      message: clip(text || 'Finished.', 300),
    })
    .catch(() => undefined);
}

export function listenForNotifications(
  answer: (runId: string, approvalId: string, decision: ApprovalDecision) => void,
): void {
  browser.notifications.onButtonClicked.addListener((id, index) => {
    const [kind, runId, approvalId] = id.split(SEP);
    if (kind !== 'approval' || !runId || !approvalId) return;
    // Plans are approved for the task; single actions once.
    answer(runId, approvalId, index === 0 ? 'once' : 'deny');
    void browser.notifications.clear(id);
  });
  browser.notifications.onClicked.addListener((id) => {
    const parts = id.split(SEP);
    const [conversationId, tab] =
      parts[0] === 'approval'
        ? [parts[3], parts[4]]
        : parts[0] === 'done'
          ? [parts[1], parts[2]]
          : [];
    // Opening the panel needs a user gesture, so it goes first; Chrome may
    // or may not count a notification click as one.
    if (tab) openPanelOn(Number(tab)).catch(() => undefined);
    void (async () => {
      const shown = tab ? await showTab(Number(tab)) : false;
      if (!shown && conversationId) await openConversation(conversationId);
    })();
    void browser.notifications.clear(id);
  });
}

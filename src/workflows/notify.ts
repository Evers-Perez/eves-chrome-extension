// Desktop notifications for runs nobody is watching: approval requests (with
// Allow once / Deny buttons) and finished scheduled tasks. Clicking one opens
// its conversation.
import { browser } from 'wxt/browser';
import type { ApprovalDecision, ApprovalRequest } from '../permissions/gate.ts';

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

export async function notifyApproval(
  runId: string,
  conversationId: string,
  request: ApprovalRequest,
): Promise<void> {
  const id = ['approval', runId, request.approvalId, conversationId].join(SEP);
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
): Promise<void> {
  await browser.notifications
    .clear(['approval', runId, approvalId, conversationId].join(SEP))
    .catch(() => undefined);
}

export async function notifyFinished(
  conversationId: string,
  title: string,
  text: string,
): Promise<void> {
  await browser.notifications
    .create(['done', conversationId].join(SEP), {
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
    const conversationId = parts[0] === 'approval' ? parts[3] : parts[0] === 'done' ? parts[1] : '';
    if (conversationId) void openConversation(conversationId);
    void browser.notifications.clear(id);
  });
}

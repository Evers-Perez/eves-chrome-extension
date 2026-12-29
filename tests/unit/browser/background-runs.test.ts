import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import { mayActivate } from '../../../src/browser/agent-tabs.ts';
import { groupTitle } from '../../../src/browser/attention.ts';
import { holdWorker, workerHolds } from '../../../src/browser/keep-alive.ts';
import type { ApprovalRequest } from '../../../src/permissions/gate.ts';

const notify = vi.hoisted(() => ({
  notifyApproval: vi.fn(() => Promise.resolve()),
  clearApprovalNotice: vi.fn(() => Promise.resolve()),
  notifyFinished: vi.fn(() => Promise.resolve()),
}));
vi.mock('../../../src/workflows/notify.ts', () => notify);

const { askUser, resolveApproval, UNATTENDED_APPROVAL_MS } =
  await import('../../../src/browser/agent-runner.ts');

const request: ApprovalRequest = {
  approvalId: 'a1',
  tool: 'left_click',
  site: 'example.com',
  url: 'https://example.com/',
  description: 'Click "Save"',
};

describe('when a run may bring a tab to the front', () => {
  it('only while the user is on one of its tabs', () => {
    expect(mayActivate(false, 1, [1, 2])).toBe(true);
    expect(mayActivate(false, 2, [1, 2])).toBe(true);
    expect(mayActivate(false, 3, [1, 2])).toBe(false);
    expect(mayActivate(false, undefined, [1, 2])).toBe(false);
  });

  it('never for background runs', () => {
    expect(mayActivate(true, 1, [1, 2])).toBe(false);
  });
});

describe('run status in the group title', () => {
  it('names the state after the group title', () => {
    expect(groupTitle('Eves', 'working')).toBe('Eves');
    expect(groupTitle('Eves', 'needs-you')).toBe('Eves · needs you');
    expect(groupTitle('Eves /daily', 'done')).toBe('Eves /daily · done');
    expect(groupTitle('Eves', 'failed')).toBe('Eves · failed');
    expect(groupTitle('Stale PR comments', 'working')).toBe('Stale PR comments');
    expect(groupTitle('Stale PR comments', 'needs-you')).toBe('Stale PR comments · needs you');
    expect(groupTitle('Stale PR comments', 'done')).toBe('Stale PR comments · done');
    expect(groupTitle('Stale PR comments', 'failed')).toBe('Stale PR comments · failed');
    expect(groupTitle('Stale PR comments', 'stopped')).toBe('Stale PR comments · stopped');
  });
});

describe('keeping the worker alive', () => {
  it('holds while any reply or task runs', () => {
    const a = holdWorker();
    const b = holdWorker();
    expect(workerHolds()).toBe(2);
    a();
    a();
    expect(workerHolds()).toBe(1);
    b();
    expect(workerHolds()).toBe(0);
  });
});

describe('asking for approval', () => {
  beforeEach(() => {
    fakeBrowser.reset();
    vi.useFakeTimers();
    vi.spyOn(fakeBrowser.action, 'setBadgeText').mockResolvedValue();
    vi.spyOn(fakeBrowser.action, 'setBadgeBackgroundColor').mockResolvedValue();
    vi.spyOn(fakeBrowser.action, 'setTitle').mockResolvedValue();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('notifies a user who is not watching, and waits for them', async () => {
    const waiting: boolean[] = [];
    const answer = askUser('run1', request, () => undefined, new AbortController().signal, {
      conversationId: 'c1',
      tabId: 7,
      watched: () => Promise.resolve(false),
      onWaiting: (w) => waiting.push(w),
    });
    await vi.advanceTimersByTimeAsync(0);
    expect(notify.notifyApproval).toHaveBeenCalledWith('run1', 'c1', request, 7);
    expect(fakeBrowser.action.setBadgeText).toHaveBeenLastCalledWith({ text: '!' });
    // No time limit for a run the user started.
    await vi.advanceTimersByTimeAsync(UNATTENDED_APPROVAL_MS * 2);
    resolveApproval('run1', 'a1', 'once');
    await expect(answer).resolves.toBe('once');
    expect(waiting).toEqual([true, false]);
    expect(notify.clearApprovalNotice).toHaveBeenCalledWith('run1', 'a1', 'c1', 7);
    expect(fakeBrowser.action.setBadgeText).toHaveBeenLastCalledWith({ text: '' });
  });

  it('says on the toolbar button that a task needs you, until it is answered', async () => {
    const answer = askUser('run4', request, () => undefined, new AbortController().signal);
    expect(fakeBrowser.action.setTitle).toHaveBeenLastCalledWith({
      title: 'Eves: a task needs you',
    });
    resolveApproval('run4', 'a1', 'once');
    await answer;
    expect(fakeBrowser.action.setTitle).toHaveBeenLastCalledWith({ title: 'Open Eves' });
  });

  it('asks only in the panel when the user is watching', async () => {
    const answer = askUser('run2', request, () => undefined, new AbortController().signal, {
      conversationId: 'c2',
      watched: () => Promise.resolve(true),
    });
    await vi.advanceTimersByTimeAsync(0);
    resolveApproval('run2', 'a1', 'deny');
    await expect(answer).resolves.toBe('deny');
    expect(notify.notifyApproval).not.toHaveBeenCalledWith('run2', 'c2', request, undefined);
    expect(notify.clearApprovalNotice).not.toHaveBeenCalledWith('run2', 'a1', 'c2', undefined);
  });

  it('gives up on an unattended request after the time limit', async () => {
    const answer = askUser('run3', request, () => undefined, new AbortController().signal, {
      conversationId: 'c3',
      unattended: true,
    });
    expect(notify.notifyApproval).toHaveBeenCalledWith('run3', 'c3', request, undefined);
    await vi.advanceTimersByTimeAsync(UNATTENDED_APPROVAL_MS);
    await expect(answer).resolves.toBe('unanswered');
  });
});

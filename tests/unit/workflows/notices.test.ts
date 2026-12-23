// What the notifications say, from docs/design/copy-deck-panel.md: a task that
// ended while nobody watched, a scheduled shortcut, and an approval.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import type { BackgroundEvent } from '../../../src/agent/protocol.ts';
import { updateSettings } from '../../../src/storage/settings.ts';
import type { Shortcut } from '../../../src/storage/shortcuts.ts';
import { notifyApproval } from '../../../src/workflows/notify.ts';

const loop = vi.hoisted(() => ({ runAgent: vi.fn() }));
vi.mock('../../../src/agent/loop.ts', () => loop);
const chat = vi.hoisted(() => ({ runChat: vi.fn() }));
vi.mock('../../../src/agent/chat.ts', () => chat);

const { startAgentRun } = await import('../../../src/browser/agent-runner.ts');
const { runShortcut } = await import('../../../src/workflows/scheduler.ts');

const emitTo = (deps: unknown) => (deps as { emit: (event: BackgroundEvent) => void }).emit;

/** The title and text of each notification on screen. */
function notices() {
  return Object.values(fakeBrowser.notifications.getAllCreateOptions()).map((n) => ({
    title: n.title,
    message: n.message,
  }));
}

beforeEach(async () => {
  fakeBrowser.reset();
  loop.runAgent.mockReset();
  chat.runChat.mockReset();
  vi.stubGlobal('fetch', () => Promise.reject(new Error('offline')));
  // Overloaded functions: the type of each spy is the callback form's.
  vi.spyOn(fakeBrowser.declarativeNetRequest, 'getDynamicRules').mockResolvedValue([] as never);
  vi.spyOn(fakeBrowser.declarativeNetRequest, 'updateDynamicRules').mockResolvedValue();
  await updateSettings({ server: { baseUrl: 'http://localhost:1', apiKey: '', model: 'mock' } });
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe('a task that ends while the user is on another tab', () => {
  /** Runs a task in one tab with the user on another. */
  async function runUnwatched(end: BackgroundEvent) {
    const tab = await fakeBrowser.tabs.create({ url: 'https://example.com/', active: false });
    const front = await fakeBrowser.tabs.create({ url: 'https://example.org/', active: true });
    // The fake browser has no focused window, so it can't find the tab in front.
    vi.spyOn(fakeBrowser.tabs, 'query').mockResolvedValue([front] as never);
    loop.runAgent.mockImplementation((_input: unknown, deps: unknown) => {
      emitTo(deps)(end);
      return Promise.resolve();
    });
    await startAgentRun('run1', [{ role: 'user', content: 'Buy milk' }], () => undefined, {
      conversationId: 'c1',
      ...(tab.id !== undefined ? { tabId: tab.id } : {}),
    });
  }

  it("says Eves couldn't finish it, and why", async () => {
    await runUnwatched({ type: 'chat.error', id: 'run1', kind: 'unknown', message: 'Try again.' });
    expect(notices()).toEqual([{ title: "Eves couldn't finish the task", message: 'Try again.' }]);
  });

  it('says it is finished when the reply has no text', async () => {
    await runUnwatched({ type: 'chat.done', id: 'run1', finishReason: 'stop' });
    expect(notices()).toEqual([{ title: 'Eves finished the task', message: 'Finished.' }]);
  });
});

describe('a scheduled shortcut that ends', () => {
  const shortcut: Shortcut = {
    id: 's1',
    name: 'morning-news',
    prompt: 'Summarize the news.',
    mode: 'chat',
    createdAt: 0,
  };

  /** Runs the shortcut, with a chat that ends in these events. */
  async function runEndingWith(...events: BackgroundEvent[]) {
    chat.runChat.mockImplementation((run: unknown) => {
      events.forEach(emitTo(run));
      return Promise.resolve();
    });
    await runShortcut(shortcut, () => undefined);
  }

  it('shows the reply when it finished', async () => {
    await runEndingWith(
      { type: 'chat.content', id: 'r', text: 'All quiet.' },
      { type: 'chat.done', id: 'r', finishReason: 'stop' },
    );
    expect(notices()).toEqual([{ title: '/morning-news finished', message: 'All quiet.' }]);
  });

  it("shows the reply's own error when it has one", async () => {
    await runEndingWith({ type: 'chat.error', id: 'r', kind: 'unknown', message: 'No model.' });
    expect(notices()).toEqual([{ title: "/morning-news didn't finish", message: 'No model.' }]);
  });

  it("says it didn't finish when the reply gives no reason", async () => {
    await runEndingWith();
    expect(notices()).toEqual([
      { title: "/morning-news didn't finish", message: "Didn't finish." },
    ]);
  });

  it('says it was stopped', async () => {
    await runEndingWith({ type: 'chat.error', id: 'r', kind: 'aborted', message: 'aborted' });
    expect(notices()).toEqual([{ title: "/morning-news didn't finish", message: 'Stopped.' }]);
  });

  it('puts a bare exception in parentheses after what went wrong', async () => {
    chat.runChat.mockRejectedValue(new TypeError('x is undefined'));
    await runShortcut(shortcut, () => undefined);
    expect(notices()).toEqual([
      {
        title: "/morning-news didn't finish",
        message: "Eves couldn't run the shortcut. (x is undefined)",
      },
    ]);
  });

  it('leaves the parentheses out when the exception has no message', async () => {
    chat.runChat.mockRejectedValue(new Error());
    await runShortcut(shortcut, () => undefined);
    expect(notices()).toEqual([
      { title: "/morning-news didn't finish", message: "Eves couldn't run the shortcut." },
    ]);
  });
});

describe('an approval', () => {
  it('shows the action, the site and the risk, and no tool name or tab id', async () => {
    await notifyApproval(
      'run1',
      'c1',
      {
        approvalId: 'a1',
        tool: 'form_input',
        site: 'example.com',
        url: 'https://example.com/',
        description: 'Check "I agree"',
        risk: 'agrees to terms',
      },
      4711,
    );
    expect(notices()).toEqual([
      { title: 'Eves: allow on example.com?', message: 'Check "I agree" This agrees to terms.' },
    ]);
  });
});

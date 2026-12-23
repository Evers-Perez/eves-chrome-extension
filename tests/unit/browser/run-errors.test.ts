// What the reply says when a task can't start or ends badly, from
// docs/design/copy-deck-panel.md.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import { storage } from 'wxt/utils/storage';
import { startAssistantTurn } from '../../../src/agent/conversation.ts';
import type { AgentRunOptions } from '../../../src/browser/agent-runner.ts';
import { claimTab, releaseTabs } from '../../../src/browser/tab-claims.ts';
import type { PermissionSettings } from '../../../src/permissions/policy.ts';
import { DEFAULT_SETTINGS, updateSettings } from '../../../src/storage/settings.ts';

const loop = vi.hoisted(() => ({ runAgent: vi.fn() }));
vi.mock('../../../src/agent/loop.ts', () => loop);

const { agentRunSnapshot, startAgentRun } = await import('../../../src/browser/agent-runner.ts');

const server = { baseUrl: 'http://localhost:1', apiKey: '', model: 'mock' };

beforeEach(async () => {
  fakeBrowser.reset();
  loop.runAgent.mockReset();
  vi.stubGlobal('fetch', () => Promise.reject(new Error('offline')));
  // Overloaded functions: the type of each spy is the callback form's.
  vi.spyOn(fakeBrowser.declarativeNetRequest, 'getDynamicRules').mockResolvedValue([] as never);
  vi.spyOn(fakeBrowser.declarativeNetRequest, 'updateDynamicRules').mockResolvedValue();
  await updateSettings({ server });
});
/** Ends what a test left running, also when it fails. */
let cleanUp: (() => unknown) | undefined;
afterEach(async () => {
  await cleanUp?.();
  cleanUp = undefined;
  vi.unstubAllGlobals();
});

let count = 0;
/** Runs a task to its end, and returns what the reply says went wrong. */
async function errorOf(options: AgentRunOptions = {}): Promise<string | undefined> {
  const messages = [{ role: 'user' as const, content: 'Buy milk' }];
  const turn = await startAgentRun(`run${String(++count)}`, messages, () => undefined, options);
  expect(turn.status).toBe('error');
  return turn.error;
}

async function openTab(): Promise<number> {
  const tab = await fakeBrowser.tabs.create({ url: 'https://example.com/' });
  return tab.id ?? -1;
}

const allow = (permissions: Partial<PermissionSettings>) => updateSettings({ permissions });

describe('a task that cannot start', () => {
  it('asks for a server and a model when none is chosen', async () => {
    await updateSettings({ server: DEFAULT_SETTINGS.server });
    expect(await errorOf()).toBe('Choose a server and a model in the settings first.');
  });

  it.each([
    [
      1,
      'Eves is already running 1 task, the most at once. Stop it, wait for it to finish, or change Tasks at once in the settings.',
    ],
    [
      2,
      'Eves is already running 2 tasks, the most at once. Stop one, wait for one to finish, or change Tasks at once in the settings.',
    ],
  ])('says how to make room when %i may run at once', async (maxRuns, text) => {
    await updateSettings({ agent: { maxRuns } });
    const running: Promise<unknown>[] = [];
    const working = new Promise<void>((resolve) => {
      cleanUp = async () => {
        resolve();
        await Promise.all(running);
      };
    });
    loop.runAgent.mockReturnValue(working);
    for (let i = 0; i < maxRuns; i++) running.push(errorOf({ tabId: await openTab() }));
    await vi.waitFor(() => {
      expect(loop.runAgent).toHaveBeenCalledTimes(maxRuns);
    });
    expect(await errorOf({ tabId: await openTab() })).toBe(text);
  });

  it('says there is no tab to work in', async () => {
    vi.spyOn(fakeBrowser.tabs, 'create').mockResolvedValue({} as never);
    expect(await errorOf({ background: true })).toBe(
      "Eves couldn't find a tab to work in. Try again.",
    );
  });

  it("says the chat's tab was closed", async () => {
    vi.spyOn(fakeBrowser.tabs, 'get').mockRejectedValue(new Error('No tab with id: 7.'));
    expect(await errorOf({ tabId: 7 })).toBe('The tab this chat belongs to was closed.');
  });

  it('gives the reason a start page is blocked', async () => {
    expect(await errorOf({ startUrl: 'https://www.chase.com/' })).toBe(
      "Eves can't start on chase.com. chase.com is on the default blocklist (banking, payments and account security). You can allow it in the settings.",
    );
  });

  it('says a start page the person blocked is blocked', async () => {
    await allow({ sites: { 'example.com': 'block' } });
    expect(await errorOf({ startUrl: 'https://example.com/' })).toBe(
      "Eves can't start on example.com. The site is blocked.",
    );
  });

  it('says another task is using the tab', async () => {
    const tabId = await openTab();
    claimTab('another', tabId);
    cleanUp = () => releaseTabs('another');
    expect(await errorOf({ tabId })).toBe(
      'Eves is already working in this tab on another task. Stop that task first, or start this one in another tab.',
    );
  });
});

describe('a task that ends badly', () => {
  it('puts a bare exception in parentheses after what to do', async () => {
    loop.runAgent.mockRejectedValue(new TypeError('x is undefined'));
    expect(await errorOf({ tabId: await openTab() })).toBe(
      "Eves couldn't finish the reply. Try again. (x is undefined)",
    );
  });

  it('leaves the parentheses out when the exception has no message', async () => {
    loop.runAgent.mockRejectedValue(new Error());
    expect(await errorOf({ tabId: await openTab() })).toBe(
      "Eves couldn't finish the reply. Try again.",
    );
  });

  it('says so when it ends with no result', async () => {
    loop.runAgent.mockResolvedValue('answered');
    expect(await errorOf({ tabId: await openTab() })).toBe('The task ended unexpectedly.');
  });

  it('says so when the extension restarted during it', async () => {
    await storage.setItem('session:agentRuns', {
      old: { ...startAssistantTurn('old'), steps: [] },
    });
    expect(await agentRunSnapshot('old')).toMatchObject({
      status: 'error',
      error: 'The task was interrupted when the extension restarted. Ask again to continue.',
    });
  });
});

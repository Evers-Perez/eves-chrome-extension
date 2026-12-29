// Which tabs a new task may act in again after the person pressed Cancel on
// Chrome's debugging bar.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import type { AgentRunOptions } from '../../../src/browser/agent-runner.ts';
import { isCanceled, mouseClick, resetCanceled } from '../../../src/browser/debugger.ts';
import { BRIDGE_OWNER, claimTab, releaseTabs } from '../../../src/browser/tab-claims.ts';
import { updateSettings } from '../../../src/storage/settings.ts';
import type { ToolContext } from '../../../src/tools/types.ts';

const loop = vi.hoisted(() => ({ runAgent: vi.fn() }));
vi.mock('../../../src/agent/loop.ts', () => loop);

const { startAgentRun } = await import('../../../src/browser/agent-runner.ts');

const REFUSAL =
  'The user stopped the agent from controlling this tab (Cancel on the debugging bar). Ask them before continuing.';
const GROUP = 7;

/** debugger.ts listens once, on its first attach, so this outlives a test. */
let detached: Parameters<typeof fakeBrowser.debugger.onDetach.addListener>[0] | undefined;
/** The tabs in the chat's group. */
let grouped: Set<number>;
let opened: number[];

beforeEach(async () => {
  fakeBrowser.reset();
  loop.runAgent.mockReset();
  grouped = new Set();
  opened = [];
  vi.stubGlobal('fetch', () => Promise.reject(new Error('offline')));
  // Overloaded functions: the type of each spy is the callback form's.
  vi.spyOn(fakeBrowser.declarativeNetRequest, 'getDynamicRules').mockResolvedValue([] as never);
  vi.spyOn(fakeBrowser.declarativeNetRequest, 'updateDynamicRules').mockResolvedValue();
  vi.spyOn(fakeBrowser.debugger.onDetach, 'addListener').mockImplementation((listener) => {
    detached = listener;
  });
  vi.spyOn(fakeBrowser.debugger.onEvent, 'addListener').mockReturnValue();
  vi.spyOn(fakeBrowser.debugger, 'attach').mockResolvedValue();
  vi.spyOn(fakeBrowser.debugger, 'detach').mockResolvedValue();
  vi.spyOn(fakeBrowser.debugger, 'sendCommand').mockResolvedValue({} as never);
  vi.spyOn(fakeBrowser.sidePanel, 'setOptions').mockResolvedValue();
  const group = (options: { tabIds: number[] }): unknown => {
    for (const id of options.tabIds) grouped.add(id);
    return Promise.resolve(GROUP);
  };
  vi.spyOn(fakeBrowser.tabs, 'group').mockImplementation(group as never);
  const query = (info: { groupId?: number }): unknown =>
    Promise.resolve(info.groupId === GROUP ? [...grouped].map((id) => ({ id })) : []);
  vi.spyOn(fakeBrowser.tabs, 'query').mockImplementation(query);
  const live = { id: GROUP, windowId: 0, color: 'green' };
  vi.spyOn(fakeBrowser.tabGroups, 'get').mockResolvedValue(live as never);
  vi.spyOn(fakeBrowser.tabGroups, 'update').mockResolvedValue(live as never);
  await updateSettings({ server: { baseUrl: 'http://localhost:1', apiKey: '', model: 'mock' } });
});
afterEach(() => {
  // The claims and Cancels belong to the modules, and tab ids start again.
  for (const owner of ['another', BRIDGE_OWNER]) releaseTabs(owner);
  resetCanceled(opened);
  vi.unstubAllGlobals();
});

async function openTab(): Promise<number> {
  const tab = await fakeBrowser.tabs.create({ url: 'https://example.com/' });
  if (tab.id === undefined) throw new Error('The tab has no id.');
  opened.push(tab.id);
  return tab.id;
}

/** The person presses Cancel while Eves controls the tab. */
async function cancelIn(tabId: number): Promise<void> {
  await mouseClick(tabId, 1, 1);
  detached?.({ tabId }, 'canceled_by_user');
  expect(isCanceled(tabId)).toBe(true);
}

let count = 0;
/** Runs a task to its end. `work` is what the model does in it. */
async function run(
  options: AgentRunOptions,
  work: (tabs: ToolContext['tabs']) => Promise<void> = () => Promise.resolve(),
): Promise<void> {
  let failure: unknown;
  loop.runAgent.mockImplementation(async (_run, deps: { toolContext: ToolContext }) => {
    await work(deps.toolContext.tabs).catch((err: unknown) => (failure = err));
  });
  const messages = [{ role: 'user' as const, content: 'Go on' }];
  await startAgentRun(`run${String(++count)}`, messages, () => undefined, options);
  expect(loop.runAgent).toHaveBeenCalledOnce();
  loop.runAgent.mockReset();
  if (failure) throw failure as Error;
}

const clickIn = (tabs: ToolContext['tabs']) => mouseClick(tabs.currentTabId, 1, 1);

/** A chat whose first task opened a second tab. */
async function chatWithTwoTabs() {
  const [start, other] = [await openTab(), await openTab()];
  await run({ conversationId: 'c1', tabId: start });
  grouped.add(other);
  return { start, other };
}

describe('a task that starts after a Cancel on the debugging bar', () => {
  it("can act again in the other tabs of its chat's group", async () => {
    const { start, other } = await chatWithTwoTabs();
    await cancelIn(other);
    await run({ conversationId: 'c1', tabId: start }, async (tabs) => {
      await tabs.switchTo(other);
      await clickIn(tabs);
    });
    expect(isCanceled(other)).toBe(false);
  });

  it.each([
    ['another task', 'another'],
    ['the bridge', BRIDGE_OWNER],
  ])('leaves alone a tab of the group that %s is working in', async (_who, owner) => {
    const { start, other } = await chatWithTwoTabs();
    claimTab(owner, other);
    await cancelIn(other);
    await run({ conversationId: 'c1', tabId: start });
    expect(isCanceled(other)).toBe(true);
  });

  it('leaves alone a tab outside its group', async () => {
    const { start } = await chatWithTwoTabs();
    const outside = await openTab();
    await cancelIn(outside);
    await run({ conversationId: 'c1', tabId: start });
    expect(isCanceled(outside)).toBe(true);
  });

  it.each<[string, AgentRunOptions]>([
    ['of a chat', { conversationId: 'c1' }],
    ['that belongs to no chat', {}],
  ])('can act again in the tab it starts in, as a task %s', async (_which, options) => {
    const start = await openTab();
    await cancelIn(start);
    await run({ ...options, tabId: start }, clickIn);
  });

  it('can act again in the tab it starts in, as a scheduled shortcut', async () => {
    const start = await openTab();
    await cancelIn(start);
    // Chrome gives a new tab a new id. This one is known, to have a Cancel to forget.
    const tab = await fakeBrowser.tabs.get(start);
    vi.spyOn(fakeBrowser.tabs, 'create').mockResolvedValue(tab as never);
    await run({ conversationId: 'c2', background: true, unattended: true }, clickIn);
  });
});

describe('a Cancel on the debugging bar during a task', () => {
  it('holds until the task ends, also when the task leaves the tab and comes back', async () => {
    const { start, other } = await chatWithTwoTabs();
    await run({ conversationId: 'c1', tabId: start }, async (tabs) => {
      await tabs.switchTo(other);
      await cancelIn(other);
      await expect(clickIn(tabs)).rejects.toThrow(REFUSAL);
      await tabs.switchTo(start);
      await clickIn(tabs);
      await tabs.switchTo(other);
      await expect(clickIn(tabs)).rejects.toThrow(REFUSAL);
    });
    expect(isCanceled(other)).toBe(true);
  });
});

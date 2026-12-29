// The colour a task's new tab group gets, with the tasks and the chats of the
// moment around it.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import type { AgentRunOptions } from '../../../src/browser/agent-runner.ts';
import { updateSettings } from '../../../src/storage/settings.ts';

const loop = vi.hoisted(() => ({ runAgent: vi.fn() }));
vi.mock('../../../src/agent/loop.ts', () => loop);

const { startAgentRun } = await import('../../../src/browser/agent-runner.ts');

interface Group {
  id: number;
  windowId: number;
  color: string;
}
/** The groups in the tab strip. */
let strip: Map<number, Group>;
let lastGroup: number;

beforeEach(async () => {
  fakeBrowser.reset();
  loop.runAgent.mockReset();
  strip = new Map();
  lastGroup = 0;
  vi.stubGlobal('fetch', () => Promise.reject(new Error('offline')));
  // Overloaded functions: the type of each spy is the callback form's.
  vi.spyOn(fakeBrowser.declarativeNetRequest, 'getDynamicRules').mockResolvedValue([] as never);
  vi.spyOn(fakeBrowser.declarativeNetRequest, 'updateDynamicRules').mockResolvedValue();
  vi.spyOn(fakeBrowser.sidePanel, 'setOptions').mockResolvedValue();
  const group = (options: { groupId?: number }): unknown => {
    const id = options.groupId ?? ++lastGroup;
    if (!strip.has(id)) strip.set(id, { id, windowId: 0, color: 'grey' });
    return Promise.resolve(id);
  };
  vi.spyOn(fakeBrowser.tabs, 'group').mockImplementation(group);
  vi.spyOn(fakeBrowser.tabs, 'query').mockResolvedValue([] as never);
  const get = (id: number): unknown => {
    const found = strip.get(id);
    return found ? Promise.resolve({ ...found }) : Promise.reject(new Error('No group with id'));
  };
  vi.spyOn(fakeBrowser.tabGroups, 'get').mockImplementation(get);
  const query = (): unknown => Promise.resolve([...strip.values()].map((g) => ({ ...g })));
  vi.spyOn(fakeBrowser.tabGroups, 'query').mockImplementation(query);
  const update = (id: number, change: { color?: string }): unknown => {
    const found = strip.get(id);
    if (found && change.color) found.color = change.color;
    return Promise.resolve();
  };
  vi.spyOn(fakeBrowser.tabGroups, 'update').mockImplementation(update);
  await updateSettings({ server: { baseUrl: 'http://localhost:1', apiKey: '', model: 'mock' } });
});
afterEach(() => {
  vi.unstubAllGlobals();
});

let count = 0;
async function run(conversationId: string, options: AgentRunOptions = {}) {
  const tab = await fakeBrowser.tabs.create({ url: 'https://example.com/' });
  const messages = [{ role: 'user' as const, content: 'Go on' }];
  return startAgentRun(`run${String(++count)}`, messages, () => undefined, {
    conversationId,
    tabId: tab.id ?? -1,
    ...options,
  });
}

const colors = () => [...strip.values()].map((g) => g.color);
const only = (): Group => {
  const [group] = strip.values();
  if (!group) throw new Error('There is no group.');
  return group;
};

describe("the colour of a chat's new tab group", () => {
  it('is not the one a chat that is done still has', async () => {
    await run('a');
    await run('b');
    expect(colors()).toEqual(['green', 'blue']);
  });

  it('is not the one a scheduled shortcut left', async () => {
    await run('a', { background: true, unattended: true, groupTitle: 'Eves /daily' });
    await run('b');
    expect(colors()).toEqual(['green', 'blue']);
  });

  it('is free again once the group is gone', async () => {
    await run('a');
    strip.clear();
    await run('b');
    expect(colors()).toEqual(['green']);
  });

  it('goes by the colour the person gave a group, not the one it started with', async () => {
    await run('a');
    only().color = 'blue';
    await run('b');
    await run('c');
    expect(colors()).toEqual(['blue', 'green', 'purple']);
  });

  it('may be the one of a group the person made', async () => {
    strip.set(99, { id: 99, windowId: 0, color: 'green' });
    await run('a');
    expect(colors()).toEqual(['green', 'green']);
  });

  it('is picked again when the chat comes back and its group is gone', async () => {
    await run('a');
    strip.clear();
    await run('b');
    await run('a');
    expect(colors()).toEqual(['green', 'blue']);
  });

  it('may be the one the chat had, when its group is in another window', async () => {
    await run('a');
    only().windowId = 5;
    await run('a');
    expect(colors()).toEqual(['green', 'green']);
  });

  it('is given even when Chrome does not list its groups', async () => {
    await run('a');
    vi.spyOn(fakeBrowser.tabGroups, 'query').mockRejectedValue(new Error('No.'));
    await run('b');
    expect(colors()).toHaveLength(2);
  });
});

it("a follow-up leaves its chat's group the colour it has", async () => {
  await run('a');
  await run('b');
  only().color = 'pink';
  await run('a');
  await run('b');
  expect(colors()).toEqual(['pink', 'blue']);
});

describe('tasks started at the same moment', () => {
  /** Keeps every task working until all have been started. */
  function together(...chats: string[]) {
    const end = Promise.withResolvers<undefined>();
    loop.runAgent.mockReturnValue(end.promise);
    const running = chats.map((chat) => run(chat));
    return { running, end: () => (end.resolve(undefined), Promise.all(running)) };
  }

  it('get different colours, none of them that of an open group', async () => {
    await run('a');
    const { end } = together('b', 'c');
    await vi.waitFor(() => {
      expect(loop.runAgent).toHaveBeenCalledTimes(3);
    });
    await end();
    expect(colors()).toHaveLength(3);
    expect(new Set(colors())).toEqual(new Set(['green', 'blue', 'purple']));
  });

  it('do not both pass the limit', async () => {
    await updateSettings({ agent: { maxRuns: 1 } });
    const { running, end } = together('a', 'b');
    const refused = await Promise.race(running);
    expect(refused.error).toMatch(/already running 1 task/);
    await vi.waitFor(() => {
      expect(loop.runAgent).toHaveBeenCalled();
    });
    await end();
    expect(loop.runAgent).toHaveBeenCalledOnce();
  });
});

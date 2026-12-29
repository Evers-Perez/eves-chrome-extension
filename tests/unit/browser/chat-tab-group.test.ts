// Whether a task joins its chat's tab group or makes a new one.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import { groupToJoin, openChatColors, TabGroupAgentTabs } from '../../../src/browser/agent-tabs.ts';
import { claimTitleCall, loadChatGroup } from '../../../src/storage/chat-groups.ts';

const NO_GROUP = -1;
const saved = { groupId: 7, title: 'Book it', titled: false, color: 'blue' as const };
const live = { id: 7, windowId: 1 };

describe('the tab group a task works in', () => {
  it('is the one its chat has', () => {
    expect(groupToJoin(saved, live, { windowId: 1, groupId: NO_GROUP })).toEqual({
      groupId: 7,
      moveTab: true,
    });
  });

  it('is a new one when the chat has none, or the task belongs to no chat', () => {
    expect(groupToJoin(null, undefined, { windowId: 1, groupId: NO_GROUP })).toBeNull();
  });

  it('is a new one when Chrome no longer has the group', () => {
    expect(groupToJoin(saved, undefined, { windowId: 1, groupId: NO_GROUP })).toBeNull();
  });

  it('is a new one when the group is in another window than the tab', () => {
    expect(groupToJoin(saved, live, { windowId: 2, groupId: NO_GROUP })).toBeNull();
  });

  it('is left as it is when the tab is already in it', () => {
    expect(groupToJoin(saved, live, { windowId: 1, groupId: 7 })).toEqual({
      groupId: 7,
      moveTab: false,
    });
  });

  it('takes the tab out of any other group', () => {
    expect(groupToJoin(saved, live, { windowId: 1, groupId: 9 })).toEqual({
      groupId: 7,
      moveTab: true,
    });
    expect(groupToJoin(null, undefined, { windowId: 1, groupId: 9 })).toBeNull();
  });
});

describe("the colours a chat's new tab group stays away from", () => {
  const chat = (groupId: number) => ({ ...saved, groupId });
  const chats = { a: chat(7), b: chat(8) };

  it("are those of the other chats' groups, as Chrome shows them now", () => {
    const open = [
      { id: 7, color: 'pink' as const },
      { id: 8, color: 'green' as const },
    ];
    expect(openChatColors(chats, open, 'c')).toEqual(['pink', 'green']);
    expect(openChatColors(chats, open)).toEqual(['pink', 'green']);
  });

  it("are not that of the chat's own group", () => {
    const open = [
      { id: 7, color: 'pink' as const },
      { id: 8, color: 'green' as const },
    ];
    expect(openChatColors(chats, open, 'a')).toEqual(['green']);
  });

  it('are not that of a group Chrome no longer has', () => {
    expect(openChatColors(chats, [{ id: 8, color: 'green' }], 'c')).toEqual(['green']);
    expect(openChatColors(chats, [], 'c')).toEqual([]);
  });

  it('are not that of a group no chat has, such as one the person made', () => {
    expect(openChatColors(chats, [{ id: 9, color: 'red' }], 'c')).toEqual([]);
    expect(openChatColors({}, [{ id: 9, color: 'red' }], 'c')).toEqual([]);
  });
});

describe("the title of a task's tab group", () => {
  /** What the tab strip shows. */
  let shown: string | undefined;

  beforeEach(() => {
    fakeBrowser.reset();
    shown = undefined;
    // Overloaded functions: the type of each spy is the callback form's.
    vi.spyOn(fakeBrowser.tabs, 'group').mockResolvedValue(7 as never);
    vi.spyOn(fakeBrowser.tabs, 'query').mockResolvedValue([] as never);
    const group = { id: 7, windowId: 0, color: 'blue' };
    vi.spyOn(fakeBrowser.tabGroups, 'get').mockResolvedValue(group as never);
    const update = (_id: number, change: { title?: string }): unknown => {
      shown = change.title ?? shown;
      return Promise.resolve();
    };
    vi.spyOn(fakeBrowser.tabGroups, 'update').mockImplementation(update);
  });

  const start = async (options: { title?: string; titled?: boolean } = {}) => {
    const tab = await fakeBrowser.tabs.create({ url: 'https://example.com/' });
    return TabGroupAgentTabs.start(tab.id ?? -1, {
      conversationId: 'c1',
      title: 'Go through my open PRs…',
      ...options,
    });
  };

  it('changes and keeps saying how the task is doing', async () => {
    const tabs = await start();
    expect(shown).toBe('Go through my open PRs…');
    await tabs.setStatus('needs-you');
    await tabs.setTitle('Stale PR comments');
    expect(shown).toBe('Stale PR comments · needs you');
    expect(tabs.title).toBe('Stale PR comments');
    await tabs.setStatus('working');
    expect(shown).toBe('Stale PR comments');
    await tabs.setStatus('done');
    expect(shown).toBe('Stale PR comments · done');
  });

  it('is there for the next task of the chat, which may not ask for another', async () => {
    const tabs = await start();
    expect(await claimTitleCall('c1')).toBe(true);
    await tabs.setTitle('Stale PR comments');
    await tabs.setStatus('done');

    const next = await start({ title: 'And now the rest' });
    expect(next.title).toBe('Stale PR comments');
    expect(shown).toBe('Stale PR comments');
    expect(await loadChatGroup('c1')).toMatchObject({ title: 'Stale PR comments', titled: true });
  });

  it('is never asked for when it is fixed', async () => {
    await start({ title: 'Eves /daily', titled: true });
    expect(await claimTitleCall('c1')).toBe(false);
    await start({ title: 'And now the rest' });
    expect(await claimTitleCall('c1')).toBe(false);
  });
});

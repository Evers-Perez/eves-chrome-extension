import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import {
  claimTitleCall,
  loadChatGroup,
  loadChatGroups,
  renameChatGroup,
  saveChatGroup,
  type ChatGroup,
} from '../../../src/storage/chat-groups.ts';

const group = (groupId: number): ChatGroup => ({
  groupId,
  title: 'Book it',
  titled: false,
  color: 'blue',
});

describe('the tab group of a chat', () => {
  beforeEach(() => {
    fakeBrowser.reset();
    vi.useFakeTimers({ toFake: ['Date'] });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('is remembered per chat', async () => {
    await saveChatGroup('a', group(1));
    await saveChatGroup('b', group(2));
    expect(await loadChatGroup('a')).toEqual(group(1));
    expect(await loadChatGroup('b')).toEqual(group(2));
    expect(await loadChatGroup('c')).toBeNull();
  });

  it('is listed with those of the other chats', async () => {
    expect(await loadChatGroups()).toEqual({});
    await saveChatGroup('a', group(1));
    await saveChatGroup('b', group(2));
    expect(await loadChatGroups()).toMatchObject({ a: group(1), b: group(2) });
  });

  it('is replaced when the chat gets another one', async () => {
    await saveChatGroup('a', group(1));
    await saveChatGroup('a', group(5));
    expect(await loadChatGroup('a')).toEqual(group(5));
  });

  it('is not lost when two chats save at once', async () => {
    await Promise.all([saveChatGroup('a', group(1)), saveChatGroup('b', group(2))]);
    expect(await loadChatGroup('a')).toEqual(group(1));
    expect(await loadChatGroup('b')).toEqual(group(2));
  });

  it('is forgotten for the chat saved longest ago once there are more than 100', async () => {
    // Names run backwards: Chrome hands an item's keys back in alphabetical
    // order, so the order of the keys says nothing about age.
    const name = (i: number) => `chat-${String(999 - i)}`;
    for (let i = 0; i < 100; i++) {
      vi.setSystemTime(1000 + i);
      await saveChatGroup(name(i), group(i));
    }
    vi.setSystemTime(2000);
    await saveChatGroup(name(0), group(0));
    await sortKeysLikeChrome();
    vi.setSystemTime(3000);
    await saveChatGroup(name(100), group(100));

    expect(await loadChatGroup(name(1))).toBeNull();
    expect(await loadChatGroup(name(0))).toEqual(group(0));
    expect(await loadChatGroup(name(2))).toEqual(group(2));
    expect(await loadChatGroup(name(100))).toEqual(group(100));
  });
});

describe('the title of a chat', () => {
  beforeEach(() => {
    fakeBrowser.reset();
  });

  it('is asked for once', async () => {
    await saveChatGroup('a', group(1));
    await saveChatGroup('b', group(2));
    expect(await Promise.all([claimTitleCall('a'), claimTitleCall('a')])).toEqual([true, false]);
    expect(await claimTitleCall('a')).toBe(false);
    expect(await loadChatGroup('a')).toEqual({ ...group(1), titled: true });
    expect(await claimTitleCall('b')).toBe(true);
  });

  it('is not asked for when the group has a fixed one, or there is no group', async () => {
    await saveChatGroup('a', { ...group(1), title: 'Eves /daily', titled: true });
    expect(await claimTitleCall('a')).toBe(false);
    expect(await claimTitleCall('b')).toBe(false);
    expect(await loadChatGroup('b')).toBeNull();
  });

  it('replaces the name of the group and nothing else', async () => {
    await saveChatGroup('a', group(1));
    await claimTitleCall('a');
    await renameChatGroup('a', 'Flight booking');
    expect(await loadChatGroup('a')).toEqual({
      ...group(1),
      title: 'Flight booking',
      titled: true,
    });
    await renameChatGroup('b', 'Flight booking');
    expect(await loadChatGroup('b')).toBeNull();
  });
});

async function sortKeysLikeChrome(): Promise<void> {
  const { chatGroups } = await fakeBrowser.storage.session.get('chatGroups');
  const entries = Object.entries(chatGroups as object).sort(([a], [b]) => a.localeCompare(b));
  await fakeBrowser.storage.session.set({ chatGroups: Object.fromEntries(entries) });
}

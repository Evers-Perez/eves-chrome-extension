import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import type { AssistantTurn, Turn } from '../../../src/agent/conversation.ts';
import {
  claimChatTitle,
  clearHistory,
  deleteConversation,
  listHistory,
  loadChatTitle,
  loadConversation,
  MAX_CONVERSATIONS,
  saveChatTitle,
  saveConversation,
  titleFor,
  updateTurnInHistory,
  watchHistory,
} from '../../../src/storage/history.ts';

const user = (id: string, text: string): Turn => ({ id, role: 'user', text });
const reply = (id: string, content: string, status: AssistantTurn['status']): AssistantTurn => ({
  id,
  role: 'assistant',
  content,
  reasoning: '',
  status,
  startedAt: 0,
});

describe('history', () => {
  beforeEach(() => {
    fakeBrowser.reset();
  });

  it('titles a conversation by its first message', () => {
    expect(titleFor([user('u', '  Find   a cheap\nflight ')])).toBe('Find a cheap flight');
    expect(titleFor([user('u', 'x'.repeat(100))])).toHaveLength(80);
    expect(titleFor([])).toBe('Untitled');
  });

  it('saves, lists newest first, loads and deletes', async () => {
    await saveConversation('a', [user('1', 'First')], { now: 1 });
    await saveConversation('b', [user('2', 'Second')], { now: 2 });
    await saveConversation('a', [user('1', 'First'), reply('r', 'ok', 'done')], { now: 3 });
    const list = await listHistory();
    expect(list.map((c) => [c.id, c.turns, c.createdAt, c.updatedAt])).toEqual([
      ['a', 2, 1, 3],
      ['b', 1, 2, 2],
    ]);
    expect(await loadConversation('a')).toHaveLength(2);
    await deleteConversation('a');
    expect((await listHistory()).map((c) => c.id)).toEqual(['b']);
    expect(await loadConversation('a')).toBeNull();
  });

  it('ignores empty conversations and keeps only the newest ones', async () => {
    await saveConversation('empty', []);
    expect(await listHistory()).toEqual([]);
    for (let i = 0; i <= MAX_CONVERSATIONS; i++) {
      await saveConversation(`c${String(i)}`, [user('u', String(i))], { now: i });
    }
    const list = await listHistory();
    expect(list).toHaveLength(MAX_CONVERSATIONS);
    expect(list.at(-1)?.id).toBe('c1');
    expect(await loadConversation('c0')).toBeNull();
    await clearHistory();
    expect(await listHistory()).toEqual([]);
    expect(await loadConversation('c5')).toBeNull();
  });

  it('puts a finished agent reply into its conversation', async () => {
    await saveConversation('a', [user('1', 'Do it'), reply('r', '', 'streaming')], {
      source: 'schedule',
    });
    await updateTurnInHistory('a', reply('r', 'Done.', 'done'));
    await updateTurnInHistory('missing', reply('r', 'x', 'done'));
    const turns = await loadConversation('a');
    expect(turns?.[1]).toMatchObject({ content: 'Done.', status: 'done' });
    expect((await listHistory())[0]?.source).toBe('schedule');
  });
});

describe('the short title of a chat', () => {
  beforeEach(() => {
    fakeBrowser.reset();
  });

  const save = (id: string) => saveConversation(id, [user('1', 'Go through my open PRs')]);
  const shortTitles = async () =>
    Object.fromEntries((await listHistory()).map((c) => [c.id, c.shortTitle]));
  /** The keys that hold titles, whether or not the chat is still in the list. */
  const titleKeys = async () =>
    Object.keys(await fakeBrowser.storage.local.get(null)).filter((k) => k.includes('Title'));

  it('is listed with its chat, beside the first message', async () => {
    await save('a');
    await save('b');
    await saveChatTitle('a', 'Stale PR comments');
    expect(await listHistory()).toMatchObject([
      { id: 'b', title: 'Go through my open PRs' },
      { id: 'a', title: 'Go through my open PRs', shortTitle: 'Stale PR comments' },
    ]);
    expect(await shortTitles()).toEqual({ a: 'Stale PR comments', b: undefined });
  });

  it('is kept when the chat is saved again, before, after or at the same moment', async () => {
    await save('a');
    await Promise.all([save('a'), saveChatTitle('a', 'Stale PR comments'), save('a')]);
    expect(await shortTitles()).toEqual({ a: 'Stale PR comments' });
    await save('a');
    expect(await shortTitles()).toEqual({ a: 'Stale PR comments' });
  });

  it('may be asked for once', async () => {
    await save('a');
    expect(await loadChatTitle('a')).toBeNull();
    expect(await claimChatTitle('a')).toBe(true);
    expect(await claimChatTitle('a')).toBe(false);
    // Asked for, and none came.
    expect(await loadChatTitle('a')).toEqual({ title: null });
    expect(await shortTitles()).toEqual({ a: undefined });
    await saveChatTitle('a', 'Stale PR comments');
    expect(await claimChatTitle('a')).toBe(false);
    expect(await loadChatTitle('a')).toEqual({ title: 'Stale PR comments' });
  });

  it('is never asked for in a chat a shortcut started', async () => {
    await saveConversation('s', [user('1', 'Write a haiku')], { source: 'schedule' });
    expect(await claimChatTitle('s')).toBe(false);
  });

  it('goes with its chat, when it is deleted and when the history is cleared', async () => {
    for (const id of ['a', 'b', 'c']) {
      await save(id);
      await saveChatTitle(id, `Title ${id}`);
    }
    await deleteConversation('b');
    expect(await loadChatTitle('b')).toBeNull();
    expect(await shortTitles()).toEqual({ a: 'Title a', c: 'Title c' });
    await clearHistory();
    expect(await titleKeys()).toEqual([]);
  });

  it('goes with its chat, when newer ones push it out', async () => {
    await save('oldest');
    await saveChatTitle('oldest', 'Stale PR comments');
    for (let i = 0; i < MAX_CONVERSATIONS; i++) await save(`c${String(i)}`);
    expect(await titleKeys()).toEqual([]);
  });

  it('is not left behind when it comes after its chat was deleted', async () => {
    await save('a');
    await claimChatTitle('a');
    await deleteConversation('a');
    await saveChatTitle('a', 'Stale PR comments');
    expect(await titleKeys()).toEqual([]);
  });

  it('reaches whoever watches the history', async () => {
    const seen: (string | undefined)[] = [];
    const unwatch = watchHistory((list) => {
      seen.push(list.find((c) => c.id === 'a')?.shortTitle);
    });
    await save('a');
    await vi.waitFor(() => {
      expect(seen).toEqual([undefined]);
    });
    await saveChatTitle('a', 'Stale PR comments');
    await vi.waitFor(() => {
      expect(seen.at(-1)).toBe('Stale PR comments');
    });
    unwatch();
    const count = seen.length;
    await save('a');
    await listHistory();
    expect(seen).toHaveLength(count);
  });
});

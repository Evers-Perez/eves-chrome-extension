import { beforeEach, describe, expect, it } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import type { AssistantTurn, Turn } from '../../../src/agent/conversation.ts';
import {
  clearHistory,
  deleteConversation,
  listHistory,
  loadConversation,
  MAX_CONVERSATIONS,
  saveConversation,
  titleFor,
  updateTurnInHistory,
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

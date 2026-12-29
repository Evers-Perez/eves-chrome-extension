// Saved conversations. An index of summaries (newest first) plus one storage
// item per conversation, so saving one does not rewrite the others.
//
// A chat's short title has an item of its own. The panel and the background
// both rewrite the index, with nothing to keep them apart, and either could
// erase a title kept there. Only the background sets titles.
import { browser } from 'wxt/browser';
import { storage } from 'wxt/utils/storage';
import type { AssistantTurn, Turn } from '../agent/conversation.ts';

export const MAX_CONVERSATIONS = 100;

export type ConversationSource = 'panel' | 'schedule';

export interface ConversationSummary {
  id: string;
  /** The first message, cut to fit. */
  title: string;
  createdAt: number;
  updatedAt: number;
  turns: number;
  source: ConversationSource;
}

/** A conversation as the history lists it. */
export interface HistoryEntry extends ConversationSummary {
  /** The title the model gave the chat, if it has one. */
  shortTitle?: string;
}

/** Kept once the model was asked for a chat's title. Null: none came, or not yet. */
export interface ChatTitle {
  title: string | null;
}

const indexItem = storage.defineItem<ConversationSummary[]>('local:history', { fallback: [] });

function turnsKey(id: string): `local:conversation:${string}` {
  return `local:conversation:${id}`;
}

function titleKey(id: string): `local:chatTitle:${string}` {
  return `local:chatTitle:${id}`;
}

export function titleFor(turns: Turn[]): string {
  const first = turns.find((t) => t.role === 'user');
  const text = first?.role === 'user' ? first.text.replace(/\s+/g, ' ').trim() : '';
  if (!text) return 'Untitled';
  return text.length > 80 ? `${text.slice(0, 79)}…` : text;
}

export async function listHistory(): Promise<HistoryEntry[]> {
  const list = await indexItem.getValue();
  const titles = await storage.getItems(list.map((c) => titleKey(c.id)));
  return list.map((c, i) => {
    const shortTitle = (titles[i]?.value as ChatTitle | null | undefined)?.title;
    return shortTitle ? { ...c, shortTitle } : c;
  });
}

/** Calls back with the whole list after every change to it, a chat's title included. */
export function watchHistory(callback: (list: HistoryEntry[]) => void): () => void {
  let latest = 0;
  const onChanged = (changes: Record<string, unknown>) => {
    const keys = Object.keys(changes).map((key) => `local:${key}`);
    if (!keys.some((key) => key === indexItem.key || key.startsWith(titleKey('')))) return;
    const mine = ++latest;
    void listHistory().then((list) => {
      // A change that came meanwhile brings a newer list.
      if (mine === latest) callback(list);
    });
  };
  browser.storage.local.onChanged.addListener(onChanged);
  return () => {
    latest = -1;
    browser.storage.local.onChanged.removeListener(onChanged);
  };
}

export async function loadConversation(id: string): Promise<Turn[] | null> {
  return storage.getItem<Turn[]>(turnsKey(id));
}

export async function saveConversation(
  id: string,
  turns: Turn[],
  options: { source?: ConversationSource; now?: number } = {},
): Promise<void> {
  if (turns.length === 0) return;
  const now = options.now ?? Date.now();
  const list = await indexItem.getValue();
  const existing = list.find((c) => c.id === id);
  const summary: ConversationSummary = {
    id,
    title: titleFor(turns),
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
    turns: turns.length,
    source: existing?.source ?? options.source ?? 'panel',
  };
  const next = [summary, ...list.filter((c) => c.id !== id)];
  const dropped = next.splice(MAX_CONVERSATIONS);
  await storage.setItem(turnsKey(id), turns);
  await indexItem.setValue(next);
  await removeStored(dropped.map((c) => c.id));
}

/** What is known about a chat's short title. Null when the model was never asked for one. */
export async function loadChatTitle(id: string): Promise<ChatTitle | null> {
  return storage.getItem<ChatTitle>(titleKey(id));
}

/**
 * Whether the caller may ask the model for the chat's title. True once per
 * chat, also across browser restarts, and never for a chat a shortcut started.
 */
export async function claimChatTitle(id: string): Promise<boolean> {
  const chat = (await indexItem.getValue()).find((c) => c.id === id);
  if (chat?.source === 'schedule' || (await loadChatTitle(id))) return false;
  await setChatTitle(id, { title: null });
  return true;
}

export async function saveChatTitle(id: string, title: string): Promise<void> {
  await setChatTitle(id, { title });
}

async function setChatTitle(id: string, title: ChatTitle): Promise<void> {
  await storage.setItem(titleKey(id), title);
  // The panel may have deleted the chat meanwhile. Checked after the write, so
  // a deletion that comes later still finds the title and removes it.
  if (!(await loadConversation(id))) await storage.removeItem(titleKey(id));
}

/** Puts a finished agent reply into its saved conversation, if there is one. */
export async function updateTurnInHistory(
  conversationId: string,
  turn: AssistantTurn,
): Promise<void> {
  const turns = await loadConversation(conversationId);
  if (!turns) return;
  const index = turns.findIndex((t) => t.id === turn.id);
  if (index === -1) return;
  const next = [...turns];
  next[index] = turn;
  await saveConversation(conversationId, next);
}

export async function deleteConversation(id: string): Promise<void> {
  const list = await indexItem.getValue();
  await indexItem.setValue(list.filter((c) => c.id !== id));
  await removeStored([id]);
}

export async function clearHistory(): Promise<void> {
  const list = await indexItem.getValue();
  await indexItem.setValue([]);
  await removeStored(list.map((c) => c.id));
}

/** Removes the chats' own items, all at once: their turns and their titles. */
async function removeStored(ids: string[]): Promise<void> {
  await storage.removeItems(ids.flatMap((id) => [turnsKey(id), titleKey(id)]));
}

// Saved conversations. An index of summaries (newest first) plus one storage
// item per conversation, so saving one does not rewrite the others.
import { storage } from 'wxt/utils/storage';
import type { AssistantTurn, Turn } from '../agent/conversation.ts';

export const MAX_CONVERSATIONS = 100;

export type ConversationSource = 'panel' | 'schedule';

export interface ConversationSummary {
  id: string;
  title: string;
  createdAt: number;
  updatedAt: number;
  turns: number;
  source: ConversationSource;
}

const indexItem = storage.defineItem<ConversationSummary[]>('local:history', { fallback: [] });

function turnsKey(id: string): `local:conversation:${string}` {
  return `local:conversation:${id}`;
}

export function titleFor(turns: Turn[]): string {
  const first = turns.find((t) => t.role === 'user');
  const text = first?.role === 'user' ? first.text.replace(/\s+/g, ' ').trim() : '';
  if (!text) return 'Untitled';
  return text.length > 80 ? `${text.slice(0, 79)}…` : text;
}

export async function listHistory(): Promise<ConversationSummary[]> {
  return indexItem.getValue();
}

export function watchHistory(callback: (list: ConversationSummary[]) => void): () => void {
  return indexItem.watch((list) => {
    callback(list);
  });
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
  await Promise.all(dropped.map((c) => storage.removeItem(turnsKey(c.id))));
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
  await storage.removeItem(turnsKey(id));
}

export async function clearHistory(): Promise<void> {
  const list = await indexItem.getValue();
  await Promise.all(list.map((c) => storage.removeItem(turnsKey(c.id))));
  await indexItem.setValue([]);
}

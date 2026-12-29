// The tab group each chat works in, so a follow-up message joins the group
// the chat already has. Kept in chrome.storage.session: group ids mean
// nothing after a browser restart.
import { storage } from 'wxt/utils/storage';
import type { GroupColor } from '../browser/attention.ts';

export interface ChatGroup {
  groupId: number;
  /** The group's title, without the status part ("· done"). */
  title: string;
  color: GroupColor;
}

/** Chrome doesn't keep the order of an object's keys, so each entry says how old it is. */
interface StoredGroup extends ChatGroup {
  savedAt: number;
}

const MAX_CHATS = 100;

const item = storage.defineItem<Record<string, StoredGroup>>('session:chatGroups', {
  fallback: {},
});

export async function loadChatGroup(conversationId: string): Promise<ChatGroup | null> {
  const stored = (await item.getValue())[conversationId];
  if (!stored) return null;
  const { groupId, title, color } = stored;
  return { groupId, title, color };
}

// Read, change, write back, one change at a time.
let queue: Promise<unknown> = Promise.resolve();

/** Remembers a chat's group; past 100 chats, the one saved longest ago is dropped. */
export function saveChatGroup(conversationId: string, group: ChatGroup): Promise<void> {
  const next = queue.then(async () => {
    const all = { ...(await item.getValue()), [conversationId]: { ...group, savedAt: Date.now() } };
    const newest = Object.entries(all)
      .sort(([, a], [, b]) => b.savedAt - a.savedAt)
      .slice(0, MAX_CHATS);
    await item.setValue(Object.fromEntries(newest));
  });
  queue = next.catch(() => undefined);
  return next;
}

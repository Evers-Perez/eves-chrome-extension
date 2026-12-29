// The tab group each chat works in, so a follow-up message joins the group
// the chat already has. Kept in chrome.storage.session: group ids mean
// nothing after a browser restart.
import { storage } from 'wxt/utils/storage';
import type { GroupColor } from '../browser/attention.ts';

export interface ChatGroup {
  groupId: number;
  /** The group's title, without the status part ("· done"). */
  title: string;
  /** Whether the model was asked for a title, or the group has a fixed one. It is asked once. */
  titled: boolean;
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
  const { groupId, title, titled, color } = stored;
  return { groupId, title, titled, color };
}

/** Every chat's group, by conversation id. Chrome may no longer have some of them. */
export async function loadChatGroups(): Promise<Record<string, ChatGroup>> {
  return item.getValue();
}

// Read, change, write back, one change at a time.
let queue: Promise<unknown> = Promise.resolve();
function inTurn<T>(change: () => Promise<T>): Promise<T> {
  const next = queue.then(change);
  queue = next.catch(() => undefined);
  return next;
}

/** Remembers a chat's group; past 100 chats, the one saved longest ago is dropped. */
export function saveChatGroup(conversationId: string, group: ChatGroup): Promise<void> {
  return inTurn(async () => {
    const all = { ...(await item.getValue()), [conversationId]: { ...group, savedAt: Date.now() } };
    const newest = Object.entries(all)
      .sort(([, a], [, b]) => b.savedAt - a.savedAt)
      .slice(0, MAX_CHATS);
    await item.setValue(Object.fromEntries(newest));
  });
}

/** Changes part of a chat's entry, if it has one that `when` accepts. Says whether it did. */
function patchChatGroup(
  conversationId: string,
  patch: Partial<ChatGroup>,
  when: (group: ChatGroup) => boolean = () => true,
): Promise<boolean> {
  return inTurn(async () => {
    const all = await item.getValue();
    const stored = all[conversationId];
    if (!stored || !when(stored)) return false;
    await item.setValue({ ...all, [conversationId]: { ...stored, ...patch } });
    return true;
  });
}

/**
 * Whether the caller may ask the model for the chat's title. True once per
 * chat, and never for a chat without a group or with a fixed title.
 */
export function claimTitleCall(conversationId: string): Promise<boolean> {
  return patchChatGroup(conversationId, { titled: true }, (group) => !group.titled);
}

export async function renameChatGroup(conversationId: string, title: string): Promise<void> {
  await patchChatGroup(conversationId, { title });
}

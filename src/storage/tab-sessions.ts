// Conversations that belong to tabs.
//
// Each tab the side panel is opened on has its own session: a conversation id
// and its turns, kept in chrome.storage.session (so they last until the
// browser closes). The panel learns its tab from its URL
// (`sidepanel.html?tab=<id>`). Tabs a run opens belong to the session that
// started the run, so opening the panel on one of them shows that session.
// A panel page opened without a tab (in a tab of its own, as from a
// notification) uses the "default" session.
import { storage } from 'wxt/utils/storage';
import type { Turn } from '../agent/conversation.ts';

export const DEFAULT_SESSION = 'default';

export interface TabSession {
  conversationId: string;
  turns: Turn[];
  /** Who saved it last (a panel's own id, or "background"), so a panel can tell its own saves from others'. */
  writer: string;
}

/** Tab id → the session it belongs to, for tabs that joined another tab's session. */
export type TabOwners = Record<string, string>;

const ownersItem = storage.defineItem<TabOwners>('session:tabOwners', { fallback: {} });

function sessionKey(key: string): `session:tabSession:${string}` {
  return `session:tabSession:${key}`;
}

/** The session a panel opened on this tab shows. */
export function sessionKeyFor(owners: TabOwners, tabId: number): string {
  return owners[String(tabId)] ?? String(tabId);
}

/** Owners after these tabs join the session `key`. */
export function withTabs(owners: TabOwners, key: string, tabIds: number[]): TabOwners {
  const ids = new Set(tabIds.map(String));
  return {
    ...Object.fromEntries(Object.entries(owners).filter(([tab]) => !ids.has(tab))),
    ...Object.fromEntries([...ids].filter((tab) => tab !== key).map((tab) => [tab, key])),
  };
}

/** Owners after a tab closes: it leaves its session, and tabs in its own session leave too. */
export function withoutTab(owners: TabOwners, tabId: number): TabOwners {
  const gone = String(tabId);
  return Object.fromEntries(
    Object.entries(owners).filter(([tab, owner]) => tab !== gone && owner !== gone),
  );
}

/** Owners after Chrome swaps one tab for another (prerendering, for example). */
export function withReplacedTab(owners: TabOwners, added: number, removed: number): TabOwners {
  const [from, to] = [String(removed), String(added)];
  return Object.fromEntries(
    Object.entries(owners)
      .map(([tab, owner]) => [tab === from ? to : tab, owner === from ? to : owner] as const)
      .filter(([tab, owner]) => tab !== owner),
  );
}

// Owners are read, changed and written back; queue the changes so two at
// once (two runs opening tabs) don't lose one.
let ownersQueue: Promise<unknown> = Promise.resolve();
function updateOwners(change: (owners: TabOwners) => TabOwners): Promise<void> {
  const next = ownersQueue.then(async () => {
    await ownersItem.setValue(change(await ownersItem.getValue()));
  });
  ownersQueue = next.catch(() => undefined);
  return next;
}

export async function resolveSessionKey(tabId: number): Promise<string> {
  return sessionKeyFor(await ownersItem.getValue(), tabId);
}

/** Adds tabs (ones a run opened, say) to the session `key`. */
export function claimTabs(key: string, tabIds: number[]): Promise<void> {
  return updateOwners((owners) => withTabs(owners, key, tabIds));
}

export async function loadSession(key: string): Promise<TabSession | null> {
  return storage.getItem<TabSession>(sessionKey(key));
}

export async function saveSession(key: string, session: TabSession): Promise<void> {
  await storage.setItem(sessionKey(key), session);
}

export function watchSession(key: string, callback: (session: TabSession | null) => void) {
  return storage.watch<TabSession>(sessionKey(key), callback);
}

/** A tab closed: drop its session. Its conversation is already in the history. */
export async function forgetTab(tabId: number): Promise<void> {
  await Promise.all([
    storage.removeItem(sessionKey(String(tabId))),
    updateOwners((owners) => withoutTab(owners, tabId)),
  ]);
}

/** Chrome replaced a tab with another: its session moves with it. */
export async function replaceTab(added: number, removed: number): Promise<void> {
  const session = await loadSession(String(removed));
  if (session) {
    await saveSession(String(added), session);
    await storage.removeItem(sessionKey(String(removed)));
  }
  await updateOwners((owners) => withReplacedTab(owners, added, removed));
}

/** The tab a panel belongs to, from its URL; null for the panel page opened in a tab. */
export function panelTabId(search: string): number | null {
  const value = new URLSearchParams(search).get('tab');
  if (value === null || !/^\d+$/.test(value)) return null;
  return Number(value);
}

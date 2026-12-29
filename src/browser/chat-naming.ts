// Gives a chat its short title: asks the model for it, once per chat, and
// saves it with the conversation, where the history and the chat's later tasks
// find it. Used by both modes.
import { askChatTitle, type ChatTitleRequest } from '../agent/chat-title.ts';
import { claimChatTitle, saveChatTitle } from '../storage/history.ts';
import { holdWorker } from './keep-alive.ts';

/** Title calls still going, by chat. */
const calls = new Map<string, Promise<string | null>>();

/** The title a chat is about to get. A call can outlast the reply or task that made it. */
export function comingTitle(conversationId: string): Promise<string | null> | undefined {
  return calls.get(conversationId);
}

/**
 * Asks the model for the chat's title and saves it. Null when no title came,
 * or when the chat isn't to be asked: `mayAsk` says no, it was asked before, or
 * a call is still going (see comingTitle). Never rejects. Keeps the worker
 * alive meanwhile: whatever called it may end first.
 */
export function nameChat(
  conversationId: string,
  request: ChatTitleRequest,
  mayAsk: () => Promise<boolean>,
): Promise<string | null> {
  if (calls.has(conversationId)) return Promise.resolve(null);
  const releaseWorker = holdWorker();
  const call = (async () => {
    if (!(await mayAsk()) || !(await claimChatTitle(conversationId))) return null;
    const title = await askChatTitle(request);
    // A title that can't be saved still names the chat's tab group.
    if (title) await saveChatTitle(conversationId, title).catch(() => undefined);
    return title;
  })()
    .catch(() => null)
    .finally(() => {
      calls.delete(conversationId);
      releaseWorker();
    });
  calls.set(conversationId, call);
  return call;
}

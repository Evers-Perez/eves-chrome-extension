// What a reply says when it fails. An error whose text was written for the
// person is shown as it is; anything else says what to do, with the
// exception's own message in parentheses.
import { ProviderError } from '../providers/types.ts';
import type { BackgroundEvent } from './protocol.ts';

/** An error whose message is written for the person who reads the reply. */
export class ReplyError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ReplyError';
  }
}

/** The event that ends a reply with whatever was thrown. */
export function replyErrorEvent(
  id: string,
  err: unknown,
): Extract<BackgroundEvent, { type: 'chat.error' }> {
  if (err instanceof ProviderError) {
    return { type: 'chat.error', id, kind: err.kind, message: err.message };
  }
  if (err instanceof ReplyError) {
    return { type: 'chat.error', id, kind: 'unknown', message: err.message };
  }
  const detail = err instanceof Error ? err.message : String(err);
  return {
    type: 'chat.error',
    id,
    kind: 'unknown',
    message: `Eves couldn't finish the reply. Try again.${detail ? ` (${detail})` : ''}`,
  };
}

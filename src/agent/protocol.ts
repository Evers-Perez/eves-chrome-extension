// Messages between the side panel and the background service worker.
//
// The panel opens a long-lived port named CHAT_PORT. Model calls run in the
// background, which streams events back over the port; closing the panel
// disconnects the port and stops the request.
import type { ChatMessage, ProviderErrorKind, Usage } from '../providers/types.ts';

export const CHAT_PORT = 'eves-chat';

export type PanelRequest =
  { type: 'chat.start'; id: string; messages: ChatMessage[] } | { type: 'chat.stop'; id: string };

export type BackgroundEvent =
  | { type: 'chat.reasoning'; id: string; text: string }
  | { type: 'chat.content'; id: string; text: string }
  | { type: 'chat.done'; id: string; finishReason: string; usage?: Usage }
  | {
      type: 'chat.error';
      id: string;
      kind: ProviderErrorKind | 'not_configured' | 'unknown';
      message: string;
    };

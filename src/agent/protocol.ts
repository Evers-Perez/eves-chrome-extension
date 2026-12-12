// Messages between the side panel and the background service worker.
//
// The panel opens a long-lived port named CHAT_PORT. Model calls run in the
// background, which streams events back over the port; closing the panel
// disconnects the port and stops the request.
import type { ChatMessage, ProviderErrorKind, Usage } from '../providers/types.ts';
import type { AgentStep, AssistantTurn } from './conversation.ts';

export const CHAT_PORT = 'eves-chat';

export type PanelRequest =
  | { type: 'chat.start'; id: string; messages: ChatMessage[] }
  | { type: 'chat.stop'; id: string }
  /** Runs the agent on the last user message; earlier messages are context. */
  | { type: 'agent.start'; id: string; messages: ChatMessage[] }
  /** Asks for the current state of agent runs, e.g. after reopening the panel. */
  | { type: 'agent.sync'; ids: string[] };

export type BackgroundEvent =
  | { type: 'chat.reasoning'; id: string; text: string }
  | { type: 'chat.content'; id: string; text: string }
  | { type: 'chat.done'; id: string; finishReason: string; usage?: Usage }
  | { type: 'agent.step'; id: string; step: AgentStep }
  /** The streamed text was a preamble to tool calls, not the answer. */
  | { type: 'agent.reset_content'; id: string }
  | { type: 'agent.snapshot'; id: string; turn: AssistantTurn }
  | {
      type: 'chat.error';
      id: string;
      kind: ProviderErrorKind | 'not_configured' | 'interrupted' | 'unknown';
      message: string;
    };

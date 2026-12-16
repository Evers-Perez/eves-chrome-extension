// Messages between the side panel and the background service worker.
//
// The panel opens a long-lived port named CHAT_PORT. Model calls run in the
// background, which streams events back to every open panel; closing the
// panel doesn't stop them.
import type { UploadableFile } from '../files/attachments.ts';
import type { ChatMessage, ProviderErrorKind, Usage } from '../providers/types.ts';
import type { ApprovalDecision, ApprovalRequest } from '../permissions/gate.ts';
import type { AgentStep, AssistantTurn } from './conversation.ts';

export const CHAT_PORT = 'eves-chat';

/** What a reply used: a skill or file it read, or a skill it saved. */
export type UsedKind = 'skill' | 'file' | 'saved-skill';

export type PanelRequest =
  | {
      type: 'chat.start';
      id: string;
      messages: ChatMessage[];
      /** Skills the user chose in this conversation, so load_skill can read their files. */
      skills?: string[];
      /** The user wrote about skills, so the model may save one with save_skill. */
      saveSkill?: boolean;
      /** The saved conversation the reply belongs to, updated if it ends after the panel closed. */
      conversationId?: string;
      /** The panel's session, updated likewise. */
      sessionKey?: string;
    }
  | { type: 'chat.stop'; id: string }
  /** Runs the agent on the last user message; earlier messages are context. */
  | {
      type: 'agent.start';
      id: string;
      messages: ChatMessage[];
      /** The saved conversation the reply belongs to, updated when the run ends. */
      conversationId?: string;
      /** Open this page in a new tab and start there, instead of the user's tab. */
      startUrl?: string;
      /** The tab the panel belongs to, where the task starts (without one, the tab the user is on). */
      tabId?: number;
      /** The panel's session, which tabs the run opens join. */
      sessionKey?: string;
      /** Files the user attached, which the agent may upload to pages. */
      files?: UploadableFile[];
      /** Skills the user chose in this conversation, so load_skill can read their files. */
      skills?: string[];
    }
  /** Asks for the current state of replies and agent runs, e.g. after reopening the panel. */
  | { type: 'agent.sync'; ids: string[] }
  /** The user's answer to an approval prompt. */
  | { type: 'agent.approve'; id: string; approvalId: string; decision: ApprovalDecision };

export type BackgroundEvent =
  | { type: 'chat.reasoning'; id: string; text: string }
  | { type: 'chat.content'; id: string; text: string }
  | { type: 'chat.done'; id: string; finishReason: string; usage?: Usage }
  /** The model loaded a skill or file, or saved a new skill, for this reply. */
  | { type: 'chat.used'; id: string; kind: UsedKind; name: string }
  | { type: 'agent.step'; id: string; step: AgentStep }
  /** The streamed text was a preamble to tool calls, not the answer. */
  | { type: 'agent.reset_content'; id: string }
  | { type: 'agent.snapshot'; id: string; turn: AssistantTurn }
  /** The agent waits for the user to allow or deny an action. */
  | { type: 'agent.approval'; id: string; approval: ApprovalRequest }
  | { type: 'agent.approval_done'; id: string; approvalId: string }
  | {
      type: 'chat.error';
      id: string;
      kind: ProviderErrorKind | 'not_configured' | 'interrupted' | 'unknown';
      message: string;
    };

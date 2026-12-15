// The side panel's conversation: the turns it shows, how background events
// update them, and how they become messages for the model.
import { attachmentParts, compactAttachment, type Attachment } from '../files/attachments.ts';
import type { ApprovalRequest } from '../permissions/gate.ts';
import type { ChatMessage, ContentPart, Usage } from '../providers/types.ts';
import type { BackgroundEvent, UsedKind } from './protocol.ts';
import { formatInvokedSkill, type InvokedSkill } from './skills.ts';

export interface PageContext {
  title: string;
  url: string;
  text: string;
  /** True when the page text was cut to fit the budget. */
  truncated: boolean;
}

export interface UserTurn {
  id: string;
  role: 'user';
  text: string;
  page?: PageContext;
  /** Name of the shortcut the message came from. */
  shortcut?: string;
  /** Files sent with the message, already fitted to the context budget. */
  attachments?: Attachment[];
  /** The skill the user chose with /name, sent with the message. */
  skill?: InvokedSkill;
}

export type AssistantStatus = 'streaming' | 'done' | 'stopped' | 'error';

/** One thing the agent did during a reply. */
export type AgentStep =
  | {
      id: string;
      kind: 'tool';
      name: string;
      args: Record<string, unknown>;
      status: 'running' | 'done' | 'error';
      summary?: string;
      error?: string;
      hasImage?: boolean;
    }
  /** Text the model wrote before calling tools, or a notice from the loop. */
  | { id: string; kind: 'note'; text: string };

export interface AssistantTurn {
  id: string;
  role: 'assistant';
  content: string;
  reasoning: string;
  status: AssistantStatus;
  error?: string;
  startedAt: number;
  /** Milliseconds from the start until the first answer text. */
  thinkingMs?: number;
  finishReason?: string;
  usage?: Usage;
  /** Set for agent replies. */
  steps?: AgentStep[];
  /** An action waiting for the user's approval. */
  approval?: ApprovalRequest;
  /** Skills and saved files the model loaded, and skills it saved, for this reply. */
  used?: { kind: UsedKind; name: string }[];
}

export type Turn = UserTurn | AssistantTurn;

export function newId(): string {
  return crypto.randomUUID();
}

export function startAssistantTurn(id: string, now = Date.now()): AssistantTurn {
  return { id, role: 'assistant', content: '', reasoning: '', status: 'streaming', startedAt: now };
}

/** Applies one background event to the assistant turn it belongs to. */
export function applyEvent(turns: Turn[], event: BackgroundEvent, now = Date.now()): Turn[] {
  return turns.map((turn) => {
    if (turn.role !== 'assistant' || turn.id !== event.id || turn.status !== 'streaming') {
      return turn;
    }
    return applyToTurn(turn, event, now);
  });
}

export function applyToTurn(
  turn: AssistantTurn,
  event: BackgroundEvent,
  now = Date.now(),
): AssistantTurn {
  switch (event.type) {
    case 'chat.reasoning':
      return { ...turn, reasoning: turn.reasoning + event.text };
    case 'chat.content':
      return {
        ...turn,
        content: turn.content + event.text,
        thinkingMs: turn.thinkingMs ?? (turn.reasoning ? now - turn.startedAt : undefined),
      };
    case 'chat.done':
      return {
        ...turn,
        status: 'done',
        finishReason: event.finishReason,
        ...(event.usage ? { usage: event.usage } : {}),
        thinkingMs: turn.thinkingMs ?? (turn.reasoning ? now - turn.startedAt : undefined),
      };
    case 'chat.error':
      if (event.kind === 'aborted') return { ...turn, status: 'stopped' };
      return { ...turn, status: 'error', error: event.message };
    case 'agent.step': {
      const steps = turn.steps ?? [];
      const at = steps.findIndex((s) => s.id === event.step.id);
      return {
        ...turn,
        steps:
          at === -1 ? [...steps, event.step] : steps.map((s, i) => (i === at ? event.step : s)),
      };
    }
    case 'chat.used': {
      const used = turn.used ?? [];
      if (used.some((u) => u.kind === event.kind && u.name === event.name)) return turn;
      return { ...turn, used: [...used, { kind: event.kind, name: event.name }] };
    }
    case 'agent.reset_content':
      return { ...turn, content: '' };
    case 'agent.snapshot':
      return event.turn;
    case 'agent.approval':
      return { ...turn, approval: event.approval };
    case 'agent.approval_done': {
      if (turn.approval?.approvalId !== event.approvalId) return turn;
      const { approval: _done, ...rest } = turn;
      return rest;
    }
  }
}

/** True for agent replies, which run in the background and can be resynced. */
export function isAgentTurn(turn: Turn): turn is AssistantTurn & { steps: AgentStep[] } {
  return turn.role === 'assistant' && turn.steps !== undefined;
}

/**
 * Marks replies still streaming as failed, e.g. after losing the port.
 * Agent replies are skipped unless `includeAgent` is set: they keep running
 * in the background and are resynced instead.
 */
export function failStreaming(turns: Turn[], message: string, includeAgent = false): Turn[] {
  return turns.map((t) =>
    t.role === 'assistant' && t.status === 'streaming' && (includeAgent || !isAgentTurn(t))
      ? { ...t, status: 'error', error: message }
      : t,
  );
}

/** Ids of agent replies still running, to resync. */
export function runningAgentIds(turns: Turn[]): string[] {
  return turns.filter((t) => isAgentTurn(t) && t.status === 'streaming').map((t) => t.id);
}

export function isStreaming(turns: Turn[]): boolean {
  return turns.some((t) => t.role === 'assistant' && t.status === 'streaming');
}

function escapeAttr(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
}

export function formatPageContext(page: PageContext): string {
  const note = page.truncated ? ' truncated="true"' : '';
  return `<page title="${escapeAttr(page.title)}" url="${escapeAttr(page.url)}"${note}>\n${page.text}\n</page>`;
}

function userContent(turn: UserTurn, vision: boolean): string | ContentPart[] {
  const parts: ContentPart[] = [
    ...(turn.skill ? [{ type: 'text' as const, text: formatInvokedSkill(turn.skill) }] : []),
    ...(turn.page ? [{ type: 'text' as const, text: formatPageContext(turn.page) }] : []),
    ...attachmentParts(turn.attachments ?? [], vision),
    ...(turn.text ? [{ type: 'text' as const, text: turn.text }] : []),
  ];
  // Plain text unless there is an image: some servers only take strings.
  const texts = parts.flatMap((p) => (p.type === 'text' ? [p.text] : []));
  return texts.length === parts.length ? texts.join('\n\n') : parts;
}

/**
 * Converts the visible turns into the message list sent to the model.
 * `vision` says whether attached images can be sent.
 */
export function toModelMessages(turns: Turn[], options: { vision?: boolean } = {}): ChatMessage[] {
  const out: ChatMessage[] = [];
  for (const turn of turns) {
    if (turn.role === 'user') {
      out.push({ role: 'user', content: userContent(turn, options.vision ?? false) });
    } else if (turn.content && turn.status !== 'error') {
      out.push({ role: 'assistant', content: turn.content });
    }
  }
  return out;
}

/** Turns as saved: attachments without raw bytes, and within the size cap. */
export function compactTurns(turns: Turn[]): Turn[] {
  return turns.map((t) =>
    t.role === 'user' && t.attachments
      ? { ...t, attachments: t.attachments.map(compactAttachment) }
      : t,
  );
}

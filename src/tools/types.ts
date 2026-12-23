// The browser tools the agent can call. Each tool is one file in this folder:
// its JSON schema (what the model sees) and its executor.
import type { GifRecorder } from '../browser/recorder.ts';
import type { AccessRequest } from '../permissions/gate.ts';
import type { ToolDefinition } from '../providers/types.ts';

/** The tabs the agent works in: the tab it started in plus any it opened. */
export interface AgentTabs {
  /** The tab tools act on. */
  readonly currentTabId: number;
  list(): Promise<{ id: number; title: string; url: string; current: boolean }[]>;
  create(url?: string): Promise<number>;
  switchTo(tabId: number): Promise<void>;
}

export interface ToolContext {
  tabs: AgentTabs;
  signal: AbortSignal;
  /** Whether screenshots can be sent to the model. */
  vision: boolean;
  /**
   * Checks site permissions (asking the user when needed) before a tool reads
   * or acts on a page. Throws a ToolError when the answer is no.
   */
  authorize: (request: AccessRequest) => Promise<void>;
  /** Shows a plan for approval; throws a ToolError if the user rejects it. */
  proposePlan?: (plan: { steps: string[]; sites: string[] }) => Promise<void>;
  /** Records the run as a GIF when the model asks for it. */
  recorder?: GifRecorder;
  /** Files the user attached to the task, for upload_file. */
  attachments?: { name: string; mimeType: string; size: number; base64: string }[];
  /** Runs another tool by name, for batch. */
  runTool?: (name: string, args: Record<string, unknown>, ctx: ToolContext) => Promise<ToolResult>;
}

export interface ToolResult {
  /** What the model reads. */
  text: string;
  /** A JPEG data URL, for tools that capture the screen. */
  image?: string;
  /** A one-line summary for the side panel. */
  summary?: string;
}

export interface Tool<Args = Record<string, unknown>> {
  name: string;
  description: string;
  /** JSON schema of the arguments. */
  parameters: Record<string, unknown>;
  /** Read-only tools observe; the others change pages or tabs. */
  readOnly: boolean;
  /** Tools that only make sense for models that accept images. */
  needsVision?: boolean;
  run(args: Args, ctx: ToolContext): Promise<ToolResult>;
}

/**
 * An error the model should see and can recover from (bad ref, closed tab).
 * `message` is for the model. `shown` is for the person, who reads it on the
 * failed step: leave it out when there is nothing to tell them.
 */
export class ToolError extends Error {
  constructor(
    message: string,
    readonly shown?: string,
  ) {
    super(message);
    this.name = 'ToolError';
  }
}

/** What the person reads when the tab a tool works in is gone. */
export const TAB_CLOSED = 'The tab was closed.';

export function toDefinition(tool: Tool<never>): ToolDefinition {
  return {
    type: 'function',
    function: { name: tool.name, description: tool.description, parameters: tool.parameters },
  };
}

export function defineTool<Args>(tool: Tool<Args>): Tool<Args> {
  return tool;
}

/** Reads a string argument, or throws a ToolError the model can act on. */
export function stringArg(args: Record<string, unknown>, key: string, required = true): string {
  const value = args[key];
  if (typeof value === 'string' && value.trim() !== '') return value;
  if (value === undefined && !required) return '';
  throw new ToolError(`"${key}" must be a non-empty string.`);
}

export function numberArg(args: Record<string, unknown>, key: string, fallback?: number): number {
  const value = args[key];
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim() !== '' && Number.isFinite(Number(value))) {
    return Number(value);
  }
  if (value === undefined && fallback !== undefined) return fallback;
  throw new ToolError(`"${key}" must be a number.`);
}

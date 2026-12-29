// The agent loop: ask the model, run the tools it calls, feed the results
// back, until it answers without a tool call or reaches the step limit.
import { complete as defaultComplete } from '../providers/openai.ts';
import {
  ProviderError,
  type ChatMessage,
  type Completion,
  type CompletionRequest,
  type ServerConfig,
  type StreamEvent,
  type ToolCall,
} from '../providers/types.ts';
import type { AgentSettings } from '../storage/settings.ts';
import { toDefinition, ToolError, type Tool, type ToolContext } from '../tools/types.ts';
import { fitToBudget } from './budget.ts';
import type { AgentStep } from './conversation.ts';
import type { BackgroundEvent } from './protocol.ts';
import { agentSystemPrompt } from './prompts.ts';
import { replyErrorEvent } from './reply-errors.ts';
import { formatTextToolResult, parseTextToolCalls, textToolsPrompt } from './text-tools.ts';

export interface AgentRunInput {
  /** The reply's id; every event carries it. */
  id: string;
  /** Earlier conversation followed by the task, as the last user message. */
  messages: ChatMessage[];
  /** One line about where the agent starts, e.g. the current tab. */
  startingPoint: string;
  /** Files the user attached that upload_file can use, one line each. */
  attachedFiles?: string[];
  /** The skills section of the system prompt, when the model may pick skills. */
  skills?: string;
  /** The pinned files section of the system prompt. */
  pinnedFiles?: string;
}

export interface AgentDeps {
  server: ServerConfig;
  model: string;
  settings: AgentSettings;
  tools: Tool<never>[];
  toolContext: ToolContext;
  /** Ask the model for a plan before acting. */
  requirePlan?: boolean;
  /** "native" uses the API's tool calling; "text" describes tools in the prompt. */
  toolMode: 'native' | 'text';
  signal: AbortSignal;
  emit: (event: BackgroundEvent) => void;
  /** Called once, when the model's first reply is complete and before its tools run. */
  onFirstReply?: () => void;
  /** Called after every step with the transcript so far, to persist it. */
  onStep?: (transcript: ChatMessage[]) => Promise<void>;
  complete?: (
    config: ServerConfig,
    req: CompletionRequest,
    signal?: AbortSignal,
    onEvent?: (event: StreamEvent) => void,
  ) => Promise<Completion>;
}

export type AgentOutcome = 'answered' | 'max_steps' | 'stopped' | 'error';

/** Servers say this (in various words) when a model cannot take tools. */
export function isToolsUnsupported(err: unknown): boolean {
  return (
    err instanceof ProviderError &&
    err.kind === 'bad_request' &&
    /tool/i.test(err.message) &&
    /support/i.test(err.message)
  );
}

function parseArgs(call: ToolCall): Record<string, unknown> {
  const raw = call.function.arguments.trim();
  if (!raw) return {};
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new ToolError(`The arguments were not valid JSON: ${raw.slice(0, 200)}`);
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new ToolError('The arguments must be a JSON object.');
  }
  return parsed as Record<string, unknown>;
}

export async function runAgent(input: AgentRunInput, deps: AgentDeps): Promise<AgentOutcome> {
  const { id } = input;
  const { emit, signal } = deps;
  // A function, so checks after awaits are not narrowed away.
  const aborted = () => signal.aborted;
  const complete = deps.complete ?? defaultComplete;
  const tools = new Map(deps.tools.map((t) => [t.name, t]));
  let toolMode = deps.toolMode;
  let replied = false;
  let stepCounter = 0;
  const stepId = () => `${id}:${String(++stepCounter)}`;
  const note = (text: string) => {
    emit({ type: 'agent.step', id, step: { id: stepId(), kind: 'note', text } });
  };

  const system = (): ChatMessage => ({
    role: 'system',
    content: agentSystemPrompt({
      vision: deps.toolContext.vision,
      startingPoint: input.startingPoint,
      ...(input.attachedFiles ? { attachedFiles: input.attachedFiles } : {}),
      ...(input.skills ? { skills: input.skills } : {}),
      ...(input.pinnedFiles ? { pinnedFiles: input.pinnedFiles } : {}),
      ...(deps.requirePlan ? { requirePlan: true } : {}),
      ...(toolMode === 'text' ? { textTools: textToolsPrompt(deps.tools) } : {}),
    }),
  });
  const transcript: ChatMessage[] = [...input.messages];
  const effort = deps.settings.reasoningEffort;

  for (let step = 1; step <= deps.settings.maxSteps; step++) {
    if (aborted()) {
      emit({ type: 'chat.error', id, kind: 'aborted', message: 'Stopped.' });
      return 'stopped';
    }

    const messages = fitToBudget([system(), ...transcript], {
      budget: deps.settings.contextBudget,
      keepLeading: 1 + input.messages.length,
    });
    let completion: Completion;
    // Set from the stream callback, so held in an object TypeScript won't narrow.
    const streamed = { content: false };
    try {
      completion = await complete(
        deps.server,
        {
          model: deps.model,
          messages,
          maxTokens: deps.settings.stepMaxTokens,
          ...(toolMode === 'native' ? { tools: deps.tools.map(toDefinition) } : {}),
          ...(effort !== 'default' ? { reasoningEffort: effort } : {}),
        },
        signal,
        (event) => {
          if (event.type === 'reasoning') emit({ type: 'chat.reasoning', id, text: event.text });
          if (event.type === 'content') {
            streamed.content = true;
            emit({ type: 'chat.content', id, text: event.text });
          }
        },
      );
    } catch (err) {
      if (toolMode === 'native' && isToolsUnsupported(err)) {
        toolMode = 'text';
        note(
          "This model doesn't accept tools through the API, so Eves describes them in the prompt instead.",
        );
        step--;
        continue;
      }
      const error = replyErrorEvent(id, err);
      emit(error);
      return error.kind === 'aborted' ? 'stopped' : 'error';
    }

    if (!replied) {
      replied = true;
      deps.onFirstReply?.();
    }

    // Some models write tool calls as text even when native calling is on.
    let calls = completion.toolCalls;
    let preamble = completion.content;
    if (calls.length === 0) {
      const parsed = parseTextToolCalls(completion.content);
      calls = parsed.calls;
      if (calls.length > 0) preamble = parsed.text;
    }

    if (calls.length === 0) {
      emit({
        type: 'chat.done',
        id,
        finishReason: completion.finishReason,
        ...(completion.usage ? { usage: completion.usage } : {}),
      });
      return 'answered';
    }

    // The text before the tool calls was narration, not the answer.
    if (streamed.content) emit({ type: 'agent.reset_content', id });
    if (preamble.trim()) note(preamble.trim());

    if (toolMode === 'native') {
      transcript.push({
        role: 'assistant',
        content: completion.content || null,
        tool_calls: calls,
      });
    } else {
      transcript.push({ role: 'assistant', content: completion.content });
    }

    // Text mode asks for one call at a time; native mode runs them in order.
    for (const call of toolMode === 'text' ? calls.slice(0, 1) : calls) {
      if (aborted()) break;
      const name = call.function.name;
      const base: Omit<Extract<AgentStep, { kind: 'tool' }>, 'status'> = {
        id: stepId(),
        kind: 'tool',
        name,
        args: {},
      };
      let resultText: string;
      let image: string | undefined;
      try {
        const args = parseArgs(call);
        base.args = args;
        emit({ type: 'agent.step', id, step: { ...base, status: 'running' } });
        const tool = tools.get(name);
        if (!tool) {
          throw new ToolError(
            `There is no tool named "${name}". Available: ${[...tools.keys()].join(', ')}.`,
          );
        }
        const result = await tool.run(args as never, deps.toolContext);
        resultText = toolMode === 'native' ? result.text : formatTextToolResult(name, result);
        image = result.image;
        emit({
          type: 'agent.step',
          id,
          step: {
            ...base,
            status: 'done',
            ...(result.summary ? { summary: result.summary } : {}),
            ...(image ? { hasImage: true } : {}),
          },
        });
      } catch (err) {
        const shown = err instanceof ToolError ? err.shown : undefined;
        // A step cut off by Stop stays unfinished, unless its error tells the person why.
        if (aborted() && !shown) break;
        const message = err instanceof Error ? err.message : String(err);
        resultText =
          toolMode === 'native'
            ? `Error: ${message}`
            : formatTextToolResult(name, { error: message });
        emit({
          type: 'agent.step',
          id,
          step: {
            ...base,
            status: 'error',
            error: message,
            ...(shown ? { errorShown: shown } : {}),
          },
        });
      }

      if (toolMode === 'native') {
        transcript.push({ role: 'tool', content: resultText, tool_call_id: call.id });
        if (image) {
          transcript.push({
            role: 'user',
            content: [
              { type: 'text', text: `Image from ${name}:` },
              { type: 'image_url', image_url: { url: image } },
            ],
          });
        }
      } else if (image) {
        transcript.push({
          role: 'user',
          content: [
            { type: 'text', text: resultText },
            { type: 'image_url', image_url: { url: image } },
          ],
        });
      } else {
        transcript.push({ role: 'user', content: resultText });
      }
    }

    await deps.onStep?.(transcript);
  }

  if (aborted()) {
    emit({ type: 'chat.error', id, kind: 'aborted', message: 'Stopped.' });
    return 'stopped';
  }
  // The reply says that it reached the limit, and what to do.
  emit({ type: 'chat.done', id, finishReason: 'max_steps' });
  return 'max_steps';
}

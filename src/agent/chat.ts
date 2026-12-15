// Plain chat: a streamed completion per user turn. When the user has skills
// the model may pick, it also gets one tool, load_skill, and a few rounds to
// use it before answering.
import { getOllamaCapabilities } from '../providers/ollama.ts';
import { complete as defaultComplete } from '../providers/openai.ts';
import {
  ProviderError,
  type ChatMessage,
  type Completion,
  type CompletionRequest,
  type ModelCapabilities,
  type ServerConfig,
  type StreamEvent,
  type ToolCall,
} from '../providers/types.ts';
import { isConfigured, type Settings } from '../storage/settings.ts';
import { pickableSkills, type Skill } from '../storage/skills.ts';
import { toDefinition, ToolError } from '../tools/types.ts';
import { isToolsUnsupported } from './loop.ts';
import { resolveModes } from './modes.ts';
import type { BackgroundEvent } from './protocol.ts';
import { chatSystemPrompt } from './prompts.ts';
import { LOAD_SKILL, loadSkill, loadSkillTool, skillsPrompt } from './skills.ts';
import { formatTextToolResult, parseTextToolCalls, textToolsPrompt } from './text-tools.ts';

/** Model calls per reply when skills are offered: loads, then the answer. */
const MAX_ROUNDS = 4;

export interface ChatRun {
  id: string;
  messages: ChatMessage[];
  settings: Settings;
  signal: AbortSignal;
  emit: (event: BackgroundEvent) => void;
  /** Enabled skills. */
  skills?: Skill[];
  /** Skills the user chose in this conversation; load_skill can read their files. */
  invoked?: string[];
  getCapabilities?: (server: ServerConfig, model: string) => Promise<ModelCapabilities | null>;
  complete?: (
    config: ServerConfig,
    req: CompletionRequest,
    signal?: AbortSignal,
    onEvent?: (event: StreamEvent) => void,
  ) => Promise<Completion>;
}

function parseArgs(call: ToolCall): Record<string, unknown> {
  try {
    const parsed: unknown = JSON.parse(call.function.arguments || '{}');
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {};
  } catch {
    throw new ToolError('The arguments were not valid JSON.');
  }
}

export async function runChat(run: ChatRun): Promise<void> {
  const { id, messages, settings, signal, emit } = run;
  if (!isConfigured(settings)) {
    emit({
      type: 'chat.error',
      id,
      kind: 'not_configured',
      message: 'Choose a server and a model in the settings first.',
    });
    return;
  }
  const complete = run.complete ?? defaultComplete;
  const skills = run.skills ?? [];
  const pickable = pickableSkills(skills);
  const invokedWithFiles = skills.some((s) => run.invoked?.includes(s.name) && s.files.length > 0);
  // Tools only when there is something to load: plain chat stays plain.
  const offerTools = pickable.length > 0 || invokedWithFiles;
  let toolMode: 'native' | 'text' = 'native';
  if (offerTools) {
    const caps = await (run.getCapabilities ?? getOllamaCapabilities)(
      settings.server,
      settings.server.model,
    ).catch(() => null);
    toolMode = resolveModes(settings.agent, caps).toolMode;
  }
  const tool = loadSkillTool(skills);
  const effort = settings.chatReasoningEffort;
  const transcript = [...messages];

  try {
    for (let round = 1; round <= MAX_ROUNDS; round++) {
      // The last round gets no tools, so the model has to answer.
      const tools = offerTools && round < MAX_ROUNDS;
      const system = [
        chatSystemPrompt(),
        ...(pickable.length ? ['', skillsPrompt(pickable)] : []),
        ...(tools && toolMode === 'text' ? ['', textToolsPrompt([tool])] : []),
      ].join('\n');
      const streamed = { content: false };
      let completion: Completion;
      try {
        completion = await complete(
          settings.server,
          {
            model: settings.server.model,
            messages: [{ role: 'system', content: system }, ...transcript],
            maxTokens: settings.maxTokens,
            ...(tools && toolMode === 'native' ? { tools: [toDefinition(tool)] } : {}),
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
        if (tools && toolMode === 'native' && isToolsUnsupported(err)) {
          toolMode = 'text';
          round--;
          continue;
        }
        throw err;
      }

      let calls = tools ? completion.toolCalls : [];
      if (tools && calls.length === 0) calls = parseTextToolCalls(completion.content).calls;
      if (calls.length === 0) {
        emit({
          type: 'chat.done',
          id,
          finishReason: completion.finishReason,
          ...(completion.usage ? { usage: completion.usage } : {}),
        });
        return;
      }

      // What the model wrote before loading a skill was not the answer.
      if (streamed.content) emit({ type: 'agent.reset_content', id });
      transcript.push(
        toolMode === 'native'
          ? { role: 'assistant', content: completion.content || null, tool_calls: calls }
          : { role: 'assistant', content: completion.content },
      );
      for (const call of toolMode === 'native' ? calls : calls.slice(0, 1)) {
        let text: string;
        try {
          if (call.function.name !== LOAD_SKILL) {
            throw new ToolError(`The only tool here is ${LOAD_SKILL}.`);
          }
          const result = loadSkill(skills, parseArgs(call));
          emit({ type: 'chat.used', id, kind: 'skill', name: result.skill });
          text = toolMode === 'native' ? result.text : formatTextToolResult(LOAD_SKILL, result);
        } catch (err) {
          const message = err instanceof Error ? err.message : String(err);
          text =
            toolMode === 'native'
              ? `Error: ${message}`
              : formatTextToolResult(call.function.name, { error: message });
        }
        transcript.push(
          toolMode === 'native'
            ? { role: 'tool', content: text, tool_call_id: call.id }
            : { role: 'user', content: text },
        );
      }
    }
  } catch (err) {
    if (err instanceof ProviderError) {
      emit({ type: 'chat.error', id, kind: err.kind, message: err.message });
    } else {
      emit({ type: 'chat.error', id, kind: 'unknown', message: String(err) });
    }
  }
}

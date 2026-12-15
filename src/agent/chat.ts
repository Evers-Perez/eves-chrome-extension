// Plain chat: a streamed completion per user turn. When the user has skills
// the model may pick or pinned files, it also gets load_skill or
// read_saved_file, and a few rounds to use them before answering. When the
// user talks about skills, it gets save_skill, so a skill it writes for them
// is saved and shows up in the "/" menu.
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
import { fileBudgetChars } from '../files/attachments.ts';
import type { SavedFile } from '../storage/files.ts';
import { toDefinition, ToolError, type Tool } from '../tools/types.ts';
import { isToolsUnsupported } from './loop.ts';
import { resolveModes } from './modes.ts';
import type { BackgroundEvent, UsedKind } from './protocol.ts';
import { chatSystemPrompt } from './prompts.ts';
import {
  pinnedFilesPrompt,
  READ_SAVED_FILE,
  readSavedFile,
  readSavedFileTool,
} from './saved-files.ts';
import {
  LOAD_SKILL,
  loadSkill,
  loadSkillTool,
  SAVE_SKILL,
  saveSkillFromChat,
  saveSkillTool,
  skillsPrompt,
} from './skills.ts';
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
  /** Saved files the user pinned; read_saved_file can read them. */
  pinnedFiles?: SavedFile[];
  /** Offer save_skill: the user wrote about skills in this conversation. */
  offerSave?: boolean;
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

/** A tool offered in chat: what the model sees, and what running it gives. */
interface ChatTool {
  tool: Tool<never>;
  run: (args: Record<string, unknown>) => Promise<{
    text: string;
    image?: string;
    used?: { kind: UsedKind; name: string };
  }>;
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
  const pinned = run.pinnedFiles ?? [];
  const invokedWithFiles = skills.some((s) => run.invoked?.includes(s.name) && s.files.length > 0);
  // Tools only when there is something to load or the user talks about
  // skills: plain chat stays plain.
  const offerSkills = pickable.length > 0 || invokedWithFiles;
  const offerSave = run.offerSave ?? false;
  let toolMode: 'native' | 'text' = 'native';
  let vision = false;
  if (offerSkills || offerSave || pinned.length > 0) {
    const caps = await (run.getCapabilities ?? getOllamaCapabilities)(
      settings.server,
      settings.server.model,
    ).catch(() => null);
    ({ toolMode, vision } = resolveModes(settings.agent, caps));
  }
  const fileOptions = { vision, budgetChars: fileBudgetChars(settings.agent.contextBudget) };
  const chatTools = new Map<string, ChatTool>();
  if (offerSkills) {
    chatTools.set(LOAD_SKILL, {
      tool: loadSkillTool(skills),
      run: (args) => {
        const result = loadSkill(skills, args);
        return Promise.resolve({ text: result.text, used: { kind: 'skill', name: result.skill } });
      },
    });
  }
  if (offerSave) {
    chatTools.set(SAVE_SKILL, {
      tool: saveSkillTool(),
      run: async (args) => {
        const result = await saveSkillFromChat(args);
        return { text: result.text, used: { kind: 'saved-skill', name: result.skill } };
      },
    });
  }
  if (pinned.length > 0) {
    chatTools.set(READ_SAVED_FILE, {
      tool: readSavedFileTool(pinned, fileOptions),
      run: async (args) => {
        const result = await readSavedFile(pinned, args, fileOptions);
        return {
          text: result.text,
          ...(result.image ? { image: result.image } : {}),
          used: { kind: 'file', name: result.name },
        };
      },
    });
  }
  const tools = [...chatTools.values()].map((t) => t.tool);
  const effort = settings.chatReasoningEffort;
  const transcript = [...messages];

  try {
    for (let round = 1; round <= MAX_ROUNDS; round++) {
      // The last round gets no tools, so the model has to answer.
      const offer = tools.length > 0 && round < MAX_ROUNDS;
      const system = [
        chatSystemPrompt(),
        ...(pickable.length ? ['', skillsPrompt(pickable)] : []),
        ...(pinned.length ? ['', pinnedFilesPrompt(pinned)] : []),
        ...(offer && toolMode === 'text' ? ['', textToolsPrompt(tools)] : []),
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
            ...(offer && toolMode === 'native' ? { tools: tools.map(toDefinition) } : {}),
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
        if (offer && toolMode === 'native' && isToolsUnsupported(err)) {
          toolMode = 'text';
          round--;
          continue;
        }
        throw err;
      }

      let calls = offer ? completion.toolCalls : [];
      if (offer && calls.length === 0) calls = parseTextToolCalls(completion.content).calls;
      if (calls.length === 0) {
        emit({
          type: 'chat.done',
          id,
          finishReason: completion.finishReason,
          ...(completion.usage ? { usage: completion.usage } : {}),
        });
        return;
      }

      // What the model wrote before using a tool was not the answer.
      if (streamed.content) emit({ type: 'agent.reset_content', id });
      transcript.push(
        toolMode === 'native'
          ? { role: 'assistant', content: completion.content || null, tool_calls: calls }
          : { role: 'assistant', content: completion.content },
      );
      for (const call of toolMode === 'native' ? calls : calls.slice(0, 1)) {
        const name = call.function.name;
        let text: string;
        let image: string | undefined;
        try {
          const handler = chatTools.get(name);
          if (!handler) {
            throw new ToolError(
              `There is no tool named "${name}". Available: ${[...chatTools.keys()].join(', ')}.`,
            );
          }
          const result = await handler.run(parseArgs(call));
          if (result.used) emit({ type: 'chat.used', id, ...result.used });
          image = result.image;
          text = toolMode === 'native' ? result.text : formatTextToolResult(name, result);
        } catch (err) {
          const message = err instanceof Error ? err.message : String(err);
          text =
            toolMode === 'native'
              ? `Error: ${message}`
              : formatTextToolResult(name, { error: message });
        }
        transcript.push(
          toolMode === 'native'
            ? { role: 'tool', content: text, tool_call_id: call.id }
            : { role: 'user', content: text },
        );
        if (image) {
          transcript.push({
            role: 'user',
            content: [
              { type: 'text', text: `Image from ${name}:` },
              { type: 'image_url', image_url: { url: image } },
            ],
          });
        }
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

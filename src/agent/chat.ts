// Plain chat: one streamed completion per user turn, no tools.
import { streamChat } from '../providers/openai.ts';
import { ProviderError, type ChatMessage } from '../providers/types.ts';
import { isConfigured, type Settings } from '../storage/settings.ts';
import type { BackgroundEvent } from './protocol.ts';
import { chatSystemPrompt } from './prompts.ts';

export interface ChatRun {
  id: string;
  messages: ChatMessage[];
  settings: Settings;
  signal: AbortSignal;
  emit: (event: BackgroundEvent) => void;
}

export async function runChat({ id, messages, settings, signal, emit }: ChatRun): Promise<void> {
  if (!isConfigured(settings)) {
    emit({
      type: 'chat.error',
      id,
      kind: 'not_configured',
      message: 'Choose a server and a model in the settings first.',
    });
    return;
  }

  const effort = settings.chatReasoningEffort;
  try {
    const stream = streamChat(
      settings.server,
      {
        model: settings.server.model,
        messages: [{ role: 'system', content: chatSystemPrompt() }, ...messages],
        maxTokens: settings.maxTokens,
        ...(effort !== 'default' ? { reasoningEffort: effort } : {}),
      },
      signal,
    );
    for await (const event of stream) {
      switch (event.type) {
        case 'reasoning':
          emit({ type: 'chat.reasoning', id, text: event.text });
          break;
        case 'content':
          emit({ type: 'chat.content', id, text: event.text });
          break;
        case 'done':
          emit({
            type: 'chat.done',
            id,
            finishReason: event.finishReason,
            ...(event.usage ? { usage: event.usage } : {}),
          });
          break;
        case 'tool_calls':
          // No tools are offered in plain chat.
          break;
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

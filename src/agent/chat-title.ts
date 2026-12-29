// A short title for a chat, written by the model: "Stale PR comments".
import { complete } from '../providers/openai.ts';
import { ThinkTagSplitter } from '../providers/think-tags.ts';
import type { ServerConfig } from '../providers/types.ts';

/** Opens the instruction of every title request. The mock model server knows them by it. */
export const TITLE_REQUEST_MARKER =
  "Write a short title for the chat that starts with the user's message.";

const INSTRUCTION = [
  TITLE_REQUEST_MARKER,
  'Say what the chat is about in 2 to 5 words, in the language of the message.',
  "Don't do what the message asks, and don't answer it.",
  'Reply with the title only: no quotes, no Markdown, no punctuation at the end.',
].join(' ');

/** A server that is busy, or slow to load the model, costs the chat its title and nothing else. */
const TIMEOUT_MS = 15_000;
const MAX_TOKENS = 60;
const MAX_MESSAGE_CHARS = 2000;

const MAX_TITLE_CHARS = 40;
const MAX_TITLE_WORDS = 6;

export interface ChatTitleRequest {
  server: ServerConfig;
  model: string;
  /** What the person wrote in the chat's first message, without pages or files. */
  firstMessage: string;
  signal: AbortSignal;
}

/**
 * Asks the model for a chat's title. Never rejects: null means there is no
 * title, because the call failed, took over 15 seconds or was stopped, or
 * because the reply wasn't one.
 */
export async function askChatTitle(request: ChatTitleRequest): Promise<string | null> {
  const { server, model, firstMessage, signal } = request;
  if (!firstMessage.trim()) return null;
  try {
    const reply = await complete(
      server,
      {
        model,
        messages: [
          { role: 'system', content: INSTRUCTION },
          { role: 'user', content: firstMessage.slice(0, MAX_MESSAGE_CHARS) },
        ],
        maxTokens: MAX_TOKENS,
        reasoningEffort: 'none',
      },
      AbortSignal.any([signal, AbortSignal.timeout(TIMEOUT_MS)]),
    );
    return reply.finishReason === 'length' ? null : cleanChatTitle(reply.content);
  } catch {
    return null;
  }
}

/**
 * The title in a model's reply, without thinking, quotes, Markdown and
 * punctuation at the end. Null when the reply holds no title: a long reply is
 * an answer or an explanation, so it isn't cut into one.
 */
export function cleanChatTitle(raw: string): string | null {
  const title = withoutThinking(raw)
    .split('\n')
    .map(cleanLine)
    .find((line) => /[\p{L}\p{N}]/u.test(line));
  if (!title) return null;
  if (title.length > MAX_TITLE_CHARS || title.split(' ').length > MAX_TITLE_WORDS) return null;
  return title.charAt(0).toUpperCase() + title.slice(1);
}

function withoutThinking(raw: string): string {
  const splitter = new ThinkTagSplitter();
  const answer = splitter.push(raw).content + splitter.flush().content;
  // Some servers put the opening tag in the prompt, so only the closing one comes back.
  return answer.split('</think>').at(-1) ?? '';
}

function cleanLine(line: string): string {
  return (
    line
      .replace(/["“”„«»「」『』`*]/g, '')
      // Single quotes and underscores stay inside a word: "Tom's", "user_id".
      .replace(/(?<![\p{L}\p{N}])['‘’_]+|['‘’_]+(?![\p{L}\p{N}])/gu, '')
      .replace(/\s+/g, ' ')
      .trim()
      .replace(/^(?:(?:#{1,6}|[>+-]) )+/, '')
      .replace(/[\s.,;:!?…。、，；：！？]+$/, '')
  );
}

// Keeps an agent's messages within the model's context window.
//
// Local servers often run 32K-64K contexts, and a single page outline or
// screenshot can take thousands of tokens. Before each call: keep only the
// newest screenshots, then shorten the oldest tool results until the
// estimate fits. The system prompt, the task and the latest steps are kept.
import type { ChatMessage, ContentPart } from '../providers/types.ts';

/** Rough, model-agnostic: English text and JSON average 3.5-4 chars a token. */
const CHARS_PER_TOKEN = 3.5;
/** A downscaled screenshot costs roughly this many tokens on common VLMs. */
export const IMAGE_TOKENS = 1_200;

export const IMAGE_REMOVED = '[Earlier screenshot removed to save context.]';
export const RESULT_SHORTENED = '[Older result shortened to save context.]';

function contentTokens(content: string | ContentPart[] | null): number {
  if (content === null) return 0;
  if (typeof content === 'string') return Math.ceil(content.length / CHARS_PER_TOKEN);
  return content.reduce(
    (n, part) =>
      n + (part.type === 'text' ? Math.ceil(part.text.length / CHARS_PER_TOKEN) : IMAGE_TOKENS),
    0,
  );
}

export function estimateTokens(messages: ChatMessage[]): number {
  return messages.reduce((n, m) => {
    const calls =
      m.role === 'assistant' && m.tool_calls
        ? m.tool_calls.reduce(
            (k, c) => k + Math.ceil((c.function.name.length + c.function.arguments.length) / 3.5),
            0,
          )
        : 0;
    return n + 4 + contentTokens(m.content) + calls;
  }, 0);
}

export interface BudgetOptions {
  /** Token budget for the prompt (leave room for the reply). */
  budget: number;
  /** How many of the newest screenshots to keep. */
  keepImages?: number;
  /** How many of the newest messages are never shortened. */
  keepRecent?: number;
  /** Leading messages never shortened (system prompt, task). */
  keepLeading?: number;
}

function isToolResult(m: ChatMessage): boolean {
  if (m.role === 'tool') return true;
  return m.role === 'user' && typeof m.content === 'string' && m.content.startsWith('<tool_result');
}

function shorten(text: string): string {
  return `${text.slice(0, 300)}\n${RESULT_SHORTENED}`;
}

export function fitToBudget(messages: ChatMessage[], options: BudgetOptions): ChatMessage[] {
  const keepImages = options.keepImages ?? 1;
  const keepRecent = options.keepRecent ?? 4;
  const keepLeading = options.keepLeading ?? 2;

  // 1. Drop all but the newest screenshots. Images in the leading messages
  // are ones the user attached, and stay.
  let imagesSeen = 0;
  const out: ChatMessage[] = [...messages]
    .reverse()
    .map((m, reversedIndex): ChatMessage => {
      if (messages.length - 1 - reversedIndex < keepLeading) return m;
      if (m.role !== 'user' || typeof m.content === 'string') return m;
      const hasImage = m.content.some((p) => p.type === 'image_url');
      if (!hasImage) return m;
      imagesSeen++;
      if (imagesSeen <= keepImages) return m;
      return {
        role: 'user',
        content: m.content.map((p) =>
          p.type === 'image_url' ? { type: 'text' as const, text: IMAGE_REMOVED } : p,
        ),
      };
    })
    .reverse();

  // 2. Shorten the oldest tool results until the estimate fits.
  let total = estimateTokens(out);
  for (let i = keepLeading; i < out.length - keepRecent && total > options.budget; i++) {
    const m = out[i];
    if (!m || !isToolResult(m) || typeof m.content !== 'string' || m.content.length < 600) {
      continue;
    }
    const before = estimateTokens([m]);
    const short = shorten(m.content);
    const replaced: ChatMessage =
      m.role === 'tool' ? { ...m, content: short } : { role: 'user', content: short };
    out[i] = replaced;
    total -= before - estimateTokens([replaced]);
  }
  return out;
}

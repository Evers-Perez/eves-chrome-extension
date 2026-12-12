// Tool calling for models (or servers) without native tool support: the tools
// are described in the system prompt, and the model replies with a tagged
// JSON object that is parsed here. The parser also catches tool calls that a
// model writes as text even when native tool calling is on.
import type { ToolCall } from '../providers/types.ts';
import type { Tool, ToolResult } from '../tools/types.ts';

export function textToolsPrompt(tools: Tool<never>[]): string {
  const list = tools
    .map(
      (t) =>
        `- ${t.name}: ${t.description}\n  arguments: ${JSON.stringify(t.parameters.properties ?? {})}`,
    )
    .join('\n');
  return [
    'You can use these tools:',
    list,
    '',
    'To use a tool, reply with only this, and nothing after it:',
    '<tool_call>{"name": "tool_name", "arguments": {...}}</tool_call>',
    'You will get the result in a <tool_result> message. Use one tool at a time.',
    'When you have the answer, reply normally without a tool call.',
  ].join('\n');
}

interface RawCall {
  name?: unknown;
  arguments?: unknown;
  args?: unknown;
  parameters?: unknown;
}

function toCall(raw: unknown, index: number): ToolCall | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as RawCall;
  if (typeof r.name !== 'string' || !r.name) return null;
  const args = r.arguments ?? r.args ?? r.parameters ?? {};
  return {
    id: `text_call_${String(index)}`,
    type: 'function',
    function: {
      name: r.name,
      arguments: typeof args === 'string' ? args : JSON.stringify(args),
    },
  };
}

function tryParse(json: string): unknown {
  try {
    return JSON.parse(json.trim());
  } catch {
    return undefined;
  }
}

/**
 * Finds tool calls written as text. Accepts <tool_call>{...}</tool_call>,
 * a fenced JSON block, or a message that is only a JSON object, each with
 * "name" and "arguments". Returns the calls and the text around them.
 */
export function parseTextToolCalls(content: string): { calls: ToolCall[]; text: string } {
  const calls: ToolCall[] = [];
  let text = content;

  const tagged = /<tool_call>\s*([\s\S]*?)\s*(?:<\/tool_call>|$)/g;
  for (const match of content.matchAll(tagged)) {
    const call = toCall(tryParse(match[1] ?? ''), calls.length);
    if (call) {
      calls.push(call);
      text = text.replace(match[0], '');
    }
  }
  if (calls.length === 0) {
    const fenced = /```(?:json|tool_call)?\s*(\{[\s\S]*?\})\s*```/g;
    for (const match of content.matchAll(fenced)) {
      const call = toCall(tryParse(match[1] ?? ''), calls.length);
      if (call) {
        calls.push(call);
        text = text.replace(match[0], '');
      }
    }
  }
  if (calls.length === 0 && content.trim().startsWith('{')) {
    const call = toCall(tryParse(content), 0);
    if (call) {
      calls.push(call);
      text = '';
    }
  }
  return { calls, text: text.trim() };
}

export function formatTextToolResult(name: string, result: ToolResult | { error: string }): string {
  const body = 'error' in result ? `Error: ${result.error}` : result.text;
  return `<tool_result name="${name}">\n${body}\n</tool_result>`;
}

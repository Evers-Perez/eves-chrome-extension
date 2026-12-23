// Client for OpenAI-compatible servers: Ollama, LM Studio, llama.cpp, vLLM
// and others that serve /v1/models and /v1/chat/completions.
import { readSseData } from './sse.ts';
import { ThinkTagSplitter } from './think-tags.ts';
import {
  ProviderError,
  type Completion,
  type CompletionRequest,
  type ServerConfig,
  type StreamEvent,
  type ToolCall,
  type Usage,
} from './types.ts';

/**
 * The server's root URL, without a trailing slash or /v1 suffix, so users can
 * paste either form.
 */
export function serverRoot(baseUrl: string): string {
  return baseUrl.trim().replace(/\/+$/, '').replace(/\/v1$/, '');
}

export function apiUrl(baseUrl: string, path: string): string {
  return `${serverRoot(baseUrl)}${path}`;
}

export function authHeaders(config: ServerConfig): Record<string, string> {
  const key = config.apiKey.trim();
  return key ? { Authorization: `Bearer ${key}` } : {};
}

export async function request(
  config: ServerConfig,
  path: string,
  init: RequestInit & { signal?: AbortSignal },
): Promise<Response> {
  let res: Response;
  try {
    res = await fetch(apiUrl(config.baseUrl, path), {
      ...init,
      headers: {
        ...(init.body ? { 'Content-Type': 'application/json' } : {}),
        ...authHeaders(config),
        ...(init.headers as Record<string, string> | undefined),
      },
    });
  } catch (err) {
    if (init.signal?.aborted) throw new ProviderError('aborted', 'Request stopped.');
    throw new ProviderError(
      'unreachable',
      `Eves couldn't reach ${serverRoot(config.baseUrl)}. Check the server address and that the server is running.` +
        (err instanceof Error ? ` (${err.message})` : ''),
    );
  }
  if (!res.ok) throw await errorFromResponse(res);
  return res;
}

async function errorFromResponse(res: Response): Promise<ProviderError> {
  let detail = '';
  try {
    const text = await res.text();
    try {
      const json = JSON.parse(text) as { error?: { message?: string } | string; message?: string };
      detail =
        (typeof json.error === 'string' ? json.error : json.error?.message) ?? json.message ?? text;
    } catch {
      detail = text;
    }
  } catch {
    // Body unreadable; the status is enough.
  }
  detail = detail.trim().slice(0, 300);
  // Last, for people who debug their own server from it.
  const cause = `(${res.status}${detail ? `: ${detail}` : ''})`;
  switch (res.status) {
    case 401:
      return new ProviderError(
        'unauthorized',
        `The server didn't accept the API key. Check the key in settings. ${cause}`,
        401,
      );
    case 403:
      return new ProviderError(
        'forbidden',
        'The server refused the request. If this is Ollama, check that requests from the extension ' +
          `reach it without an Origin header. ${cause}`,
        403,
      );
    case 404:
      return new ProviderError(
        'not_found',
        `The server didn't find the model or the address. Check both in settings. ${cause}`,
        404,
      );
    default:
      if (res.status >= 500) {
        return new ProviderError(
          'server',
          `The server failed. Try again, or check the server's log. ${cause}`,
          res.status,
        );
      }
      return new ProviderError(
        'bad_request',
        `The server didn't accept the request. ${cause}`,
        res.status,
      );
  }
}

export async function listModels(config: ServerConfig, signal?: AbortSignal): Promise<string[]> {
  const res = await request(config, '/v1/models', { method: 'GET', signal });
  const body = (await res.json()) as { data?: { id?: unknown }[] };
  if (!Array.isArray(body.data)) {
    throw new ProviderError(
      'bad_response',
      "The server's model list isn't in the format Eves expects. Check that the server address is for an OpenAI-compatible server.",
    );
  }
  return body.data
    .map((m) => m.id)
    .filter((id): id is string => typeof id === 'string')
    .sort((a, b) => a.localeCompare(b));
}

export function buildRequestBody(req: CompletionRequest, stream: boolean): Record<string, unknown> {
  return {
    model: req.model,
    messages: req.messages,
    stream,
    ...(stream ? { stream_options: { include_usage: true } } : {}),
    ...(req.tools && req.tools.length > 0 ? { tools: req.tools } : {}),
    ...(req.maxTokens ? { max_tokens: req.maxTokens } : {}),
    ...(req.reasoningEffort ? { reasoning_effort: req.reasoningEffort } : {}),
    ...(req.temperature !== undefined ? { temperature: req.temperature } : {}),
  };
}

interface ChunkDelta {
  content?: string | null;
  reasoning_content?: string | null;
  reasoning?: string | null;
  tool_calls?: {
    index?: number;
    id?: string;
    type?: string;
    function?: { name?: string; arguments?: string };
  }[];
}

interface Chunk {
  choices?: { delta?: ChunkDelta; finish_reason?: string | null }[];
  usage?: { prompt_tokens?: number; completion_tokens?: number } | null;
}

/** Streams a chat completion as reasoning, content and tool-call events. */
export async function* streamChat(
  config: ServerConfig,
  req: CompletionRequest,
  signal?: AbortSignal,
): AsyncGenerator<StreamEvent, void, undefined> {
  const res = await request(config, '/v1/chat/completions', {
    method: 'POST',
    body: JSON.stringify(buildRequestBody(req, true)),
    signal,
  });
  if (!res.body) throw new ProviderError('bad_response', 'The server sent an empty response.');

  const splitter = new ThinkTagSplitter();
  const calls = new Map<number, ToolCall>();
  let finishReason = 'stop';
  let usage: Usage | undefined;

  try {
    for await (const data of readSseData(res.body)) {
      if (data === '[DONE]') break;
      let chunk: Chunk;
      try {
        chunk = JSON.parse(data) as Chunk;
      } catch {
        throw new ProviderError(
          'bad_response',
          "Eves couldn't read part of the server's reply. Try again.",
        );
      }
      if (chunk.usage) {
        usage = {
          promptTokens: chunk.usage.prompt_tokens ?? 0,
          completionTokens: chunk.usage.completion_tokens ?? 0,
        };
      }
      const choice = chunk.choices?.[0];
      if (!choice) continue;
      if (choice.finish_reason) finishReason = choice.finish_reason;
      const delta = choice.delta;
      if (!delta) continue;

      const reasoning = delta.reasoning_content ?? delta.reasoning;
      if (reasoning) yield { type: 'reasoning', text: reasoning };
      if (delta.content) {
        const split = splitter.push(delta.content);
        if (split.reasoning) yield { type: 'reasoning', text: split.reasoning };
        if (split.content) yield { type: 'content', text: split.content };
      }
      for (const part of delta.tool_calls ?? []) {
        const index = part.index ?? calls.size;
        let call = calls.get(index);
        if (!call) {
          call = { id: '', type: 'function', function: { name: '', arguments: '' } };
          calls.set(index, call);
        }
        if (part.id) call.id = part.id;
        if (part.function?.name) call.function.name += part.function.name;
        if (part.function?.arguments) call.function.arguments += part.function.arguments;
      }
    }
  } catch (err) {
    if (signal?.aborted) throw new ProviderError('aborted', 'Request stopped.');
    throw err;
  }

  const rest = splitter.flush();
  if (rest.reasoning) yield { type: 'reasoning', text: rest.reasoning };
  if (rest.content) yield { type: 'content', text: rest.content };

  if (calls.size > 0) {
    const ordered = [...calls.entries()]
      .sort(([a], [b]) => a - b)
      .map(([index, call]) => ({ ...call, id: call.id || `call_${String(index)}` }));
    yield { type: 'tool_calls', calls: ordered };
  }
  yield { type: 'done', finishReason, ...(usage ? { usage } : {}) };
}

/** Runs a streamed completion to the end and returns the collected result. */
export async function complete(
  config: ServerConfig,
  req: CompletionRequest,
  signal?: AbortSignal,
  onEvent?: (event: StreamEvent) => void,
): Promise<Completion> {
  const result: Completion = { content: '', reasoning: '', toolCalls: [], finishReason: 'stop' };
  for await (const event of streamChat(config, req, signal)) {
    onEvent?.(event);
    switch (event.type) {
      case 'reasoning':
        result.reasoning += event.text;
        break;
      case 'content':
        result.content += event.text;
        break;
      case 'tool_calls':
        result.toolCalls = event.calls;
        break;
      case 'done':
        result.finishReason = event.finishReason;
        if (event.usage) result.usage = event.usage;
        break;
    }
  }
  return result;
}

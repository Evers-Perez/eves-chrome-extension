// A scripted stand-in for an OpenAI-compatible LLM server.
//
// Tests queue the replies the "model" should give, then point the extension
// (or a provider client) at the server's URL. Every request is recorded so a
// test can assert on what was sent: messages, tools, headers.
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { TITLE_REQUEST_MARKER } from '../../src/agent/chat-title.ts';

export interface MockToolCall {
  name: string;
  arguments: Record<string, unknown>;
}

export interface MockReply {
  /** Visible answer text. */
  content?: string;
  /** Thinking text, sent as `reasoning_content` deltas before the answer. */
  reasoning?: string;
  toolCalls?: MockToolCall[];
  /** Why the reply ended. By default "tool_calls" or "stop", whichever fits. */
  finishReason?: string;
  /** Respond with this HTTP status and body instead of a completion. */
  error?: { status: number; body: string };
  /** Send nothing until this settles, for tests that say when the reply comes. */
  hold?: Promise<unknown>;
  /** Milliseconds to wait between streamed chunks. */
  chunkDelayMs?: number;
  /**
   * Only for requests whose body contains this text, so tests running two
   * tasks at once can give each its own replies. Replies without it go to any
   * request, in order.
   */
  when?: string;
}

export interface MockModel {
  id: string;
  /** Advertised via the Ollama-style /api/show route. */
  capabilities?: string[];
}

export interface RecordedRequest {
  method: string;
  path: string;
  headers: IncomingMessage['headers'];
  body: unknown;
}

export interface RecordedTitleRequest extends RecordedRequest {
  /** Whether the client went away before the whole reply was sent. */
  canceled: boolean;
}

export interface MockLlmServer {
  url: string;
  /** Every request but those for a chat's title. */
  requests: RecordedRequest[];
  /** The requests for a chat's title. They use up no queued reply. */
  titleRequests: RecordedTitleRequest[];
  /** Queue replies, consumed in order by chat completion requests. */
  enqueue: (...replies: MockReply[]) => void;
  /** What title requests get. With null, as at the start, an empty completion. */
  setTitleReply: (reply: MockReply | null) => void;
  setModels: (models: MockModel[]) => void;
  /** When set, requests without `Authorization: Bearer <key>` get a 401. */
  setApiKey: (key: string | undefined) => void;
  /** Serves an HTML page at `path` (unauthenticated), for browser tests. */
  setPage: (path: string, html: string) => void;
  close: () => Promise<void>;
}

const DEFAULT_MODELS: MockModel[] = [
  { id: 'mock-vision', capabilities: ['completion', 'tools', 'vision', 'thinking'] },
  { id: 'mock-text', capabilities: ['completion', 'tools'] },
];

export async function startMockLlmServer(port = 0): Promise<MockLlmServer> {
  const queue: MockReply[] = [];
  const requests: RecordedRequest[] = [];
  const titleRequests: RecordedTitleRequest[] = [];
  let titleReply: MockReply | null = null;
  let models = DEFAULT_MODELS;
  let apiKey: string | undefined;
  const pages = new Map<string, string>();

  const server: Server = createServer((req, res) => {
    void handle(req, res);
  });

  async function handle(req: IncomingMessage, res: ServerResponse) {
    const path = (req.url ?? '/').split('?')[0] ?? '/';
    const raw = await readBody(req);
    let body: unknown = undefined;
    if (raw) {
      try {
        body = JSON.parse(raw);
      } catch {
        body = raw;
      }
    }
    const record = { method: req.method ?? 'GET', path, headers: req.headers, body };
    const forTitle = isTitleRequest(body);
    if (forTitle) {
      const titleRequest = { ...record, canceled: false };
      titleRequests.push(titleRequest);
      res.on('close', () => {
        titleRequest.canceled = !res.writableEnded;
      });
    } else {
      requests.push(record);
    }

    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Headers', '*');
    if (req.method === 'OPTIONS') {
      res.writeHead(204).end();
      return;
    }
    const html = req.method === 'GET' ? pages.get(path) : undefined;
    if (html !== undefined) {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }).end(html);
      return;
    }
    if (apiKey && req.headers.authorization !== `Bearer ${apiKey}`) {
      sendJson(res, 401, { error: { message: 'invalid api key' } });
      return;
    }

    if (req.method === 'GET' && path === '/v1/models') {
      sendJson(res, 200, {
        object: 'list',
        data: models.map((m) => ({ id: m.id, object: 'model', owned_by: 'mock' })),
      });
      return;
    }
    if (req.method === 'POST' && path === '/api/show') {
      const name = (body as { model?: string } | undefined)?.model;
      const model = models.find((m) => m.id === name);
      if (!model) {
        sendJson(res, 404, { error: `model '${String(name)}' not found` });
        return;
      }
      sendJson(res, 200, { capabilities: model.capabilities ?? ['completion'] });
      return;
    }
    if (req.method === 'POST' && path === '/v1/chat/completions') {
      const request = body as { stream?: boolean; model?: string };
      if (forTitle) {
        await sendCompletion(res, titleReply ?? { content: '' }, request);
        return;
      }
      const text = typeof body === 'string' ? body : JSON.stringify(body);
      const at = queue.findIndex((r) => r.when === undefined || text.includes(r.when));
      const [reply = { content: 'No reply was queued.' }] = at === -1 ? [] : queue.splice(at, 1);
      await sendCompletion(res, reply, request);
      return;
    }
    sendJson(res, 404, { error: { message: `no route for ${req.method ?? ''} ${path}` } });
  }

  await new Promise<void>((resolve) => server.listen(port, '127.0.0.1', resolve));
  const { port: actualPort } = server.address() as AddressInfo;

  return {
    url: `http://127.0.0.1:${actualPort}`,
    requests,
    titleRequests,
    enqueue: (...replies) => queue.push(...replies),
    setTitleReply: (reply) => {
      titleReply = reply;
    },
    setModels: (next) => {
      models = next;
    },
    setApiKey: (key) => {
      apiKey = key;
    },
    setPage: (path, html) => {
      pages.set(path, html);
    },
    close: () =>
      new Promise((resolve, reject) => {
        server.closeAllConnections();
        server.close((err) => {
          if (err) reject(err);
          else resolve();
        });
      }),
  };
}

function isTitleRequest(body: unknown): boolean {
  const first = (body as { messages?: { content?: unknown }[] } | undefined)?.messages?.[0];
  return typeof first?.content === 'string' && first.content.includes(TITLE_REQUEST_MARKER);
}

function readBody(req: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    req.on('data', (c: Buffer) => chunks.push(c));
    req.on('end', () => {
      resolve(Buffer.concat(chunks).toString('utf8'));
    });
    req.on('error', reject);
  });
}

function sendJson(res: ServerResponse, status: number, data: unknown) {
  res.writeHead(status, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(data));
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Splits text into small pieces so streaming is actually exercised. */
function pieces(text: string): string[] {
  return text.match(/.{1,8}/gs) ?? [];
}

async function sendCompletion(
  res: ServerResponse,
  reply: MockReply,
  request: { stream?: boolean; model?: string } | undefined,
) {
  await reply.hold;
  if (reply.error) {
    res.writeHead(reply.error.status, { 'Content-Type': 'application/json' });
    res.end(reply.error.body);
    return;
  }
  const model = request?.model ?? 'mock';
  const id = `chatcmpl-mock-${String(Date.now())}`;
  const toolCalls = (reply.toolCalls ?? []).map((call, index) => ({
    index,
    id: `call_${String(index)}_${String(Date.now())}`,
    type: 'function' as const,
    function: { name: call.name, arguments: JSON.stringify(call.arguments) },
  }));
  const finishReason = reply.finishReason ?? (toolCalls.length > 0 ? 'tool_calls' : 'stop');
  const usage = { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 };

  if (!request?.stream) {
    sendJson(res, 200, {
      id,
      object: 'chat.completion',
      model,
      choices: [
        {
          index: 0,
          finish_reason: finishReason,
          message: {
            role: 'assistant',
            content: reply.content ?? null,
            ...(reply.reasoning ? { reasoning_content: reply.reasoning } : {}),
            ...(toolCalls.length > 0 ? { tool_calls: toolCalls } : {}),
          },
        },
      ],
      usage,
    });
    return;
  }

  res.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache',
    Connection: 'keep-alive',
  });
  const send = async (delta: Record<string, unknown>, finish: string | null = null) => {
    const chunk = {
      id,
      object: 'chat.completion.chunk',
      model,
      choices: [{ index: 0, delta, finish_reason: finish }],
    };
    res.write(`data: ${JSON.stringify(chunk)}\n\n`);
    if (reply.chunkDelayMs) await sleep(reply.chunkDelayMs);
  };

  await send({ role: 'assistant' });
  for (const p of pieces(reply.reasoning ?? '')) await send({ reasoning_content: p });
  for (const p of pieces(reply.content ?? '')) await send({ content: p });
  for (const call of toolCalls) {
    // Name first, then the arguments in pieces, as real servers do.
    await send({
      tool_calls: [
        {
          index: call.index,
          id: call.id,
          type: 'function',
          function: { name: call.function.name, arguments: '' },
        },
      ],
    });
    for (const p of pieces(call.function.arguments)) {
      await send({ tool_calls: [{ index: call.index, function: { arguments: p } }] });
    }
  }
  await send({}, finishReason);
  res.write(
    `data: ${JSON.stringify({ id, object: 'chat.completion.chunk', model, choices: [], usage })}\n\n`,
  );
  res.write('data: [DONE]\n\n');
  res.end();
}

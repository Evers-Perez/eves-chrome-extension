// What a person reads when the server can't be reached or answers with an
// error, from docs/design/copy-deck-panel.md and docs/design/copy-deck-pages.md.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { testConnection } from '../../../src/providers/connection.ts';
import { complete } from '../../../src/providers/openai.ts';
import { startMockLlmServer, type MockLlmServer } from '../../mock-llm/server.ts';

let server: MockLlmServer;
beforeEach(async () => {
  server = await startMockLlmServer();
});
afterEach(async () => {
  vi.unstubAllGlobals();
  await server.close();
});

/** What the connection test says went wrong. */
async function connectionError(baseUrl = server.url): Promise<string> {
  const result = await testConnection({ baseUrl, apiKey: '' });
  if (result.ok) throw new Error('the connection worked');
  return result.message;
}

/** What a reply says went wrong. */
async function replyError(): Promise<string> {
  const config = { baseUrl: server.url, apiKey: '' };
  const err: unknown = await complete(config, { model: 'm', messages: [] }).catch(
    (e: unknown) => e,
  );
  if (!(err instanceof Error)) throw new Error('the reply worked');
  return err.message;
}

describe('an error status from the server', () => {
  it("gives a refused key's status and the server's detail in parentheses", async () => {
    server.setApiKey('k1');
    expect(await connectionError()).toBe(
      "The server didn't accept the API key. Check the key in settings. (401: invalid api key)",
    );
  });

  it("gives a wrong address's status and the server's detail in parentheses", async () => {
    expect(await connectionError(`${server.url}/api`)).toBe(
      "The server didn't find the model or the address. Check both in settings. (404: no route for GET /api/v1/models)",
    );
  });

  it.each([
    [401, "The server didn't accept the API key. Check the key in settings."],
    [
      403,
      'The server refused the request. If this is Ollama, check that requests from the extension reach it without an Origin header.',
    ],
    [404, "The server didn't find the model or the address. Check both in settings."],
    [500, "The server failed. Try again, or check the server's log."],
    [503, "The server failed. Try again, or check the server's log."],
    [400, "The server didn't accept the request."],
    [429, "The server didn't accept the request."],
  ])('says what to do about a %i, with or without a detail', async (status, text) => {
    server.enqueue({ error: { status, body: '{"error":{"message":"out of memory"}}' } });
    expect(await replyError()).toBe(`${text} (${String(status)}: out of memory)`);
    server.enqueue({ error: { status, body: '' } });
    expect(await replyError()).toBe(`${text} (${String(status)})`);
  });
});

describe('an answer that is not what a model server sends', () => {
  it("puts the error's own message, without its class name, after what to do", async () => {
    server.setPage('/v1/models', '<!doctype html><title>Router</title>');
    const message = await connectionError();
    expect(message).toMatch(
      /^Eves couldn't read the server's answer\. Check the address\. \(Unexpected token '<'.*\)$/,
    );
    expect(message).not.toMatch(/\w+Error\b/);
  });

  it('leaves the parentheses out when the error has no message', async () => {
    vi.stubGlobal('fetch', () =>
      Promise.resolve({ ok: true, json: () => Promise.reject(new Error()) }),
    );
    expect(await connectionError()).toBe(
      "Eves couldn't read the server's answer. Check the address.",
    );
  });

  it('says the address may be for another kind of server', async () => {
    server.setPage('/v1/models', '{"models":[]}');
    expect(await connectionError()).toBe(
      "The server's model list isn't in the format Eves expects. Check that the server address is for an OpenAI-compatible server.",
    );
  });

  it("says a part of the reply can't be read", async () => {
    vi.stubGlobal('fetch', () => Promise.resolve(new Response('data: {"choices": [\n\n')));
    expect(await replyError()).toBe("Eves couldn't read part of the server's reply. Try again.");
  });
});

it('says to check the address and the server when nothing answers', async () => {
  vi.stubGlobal('fetch', () => Promise.reject(new TypeError('Failed to fetch')));
  expect(await connectionError('http://localhost:11434/v1/')).toBe(
    "Eves couldn't reach http://localhost:11434. Check the server address and that the server is running. (Failed to fetch)",
  );
});

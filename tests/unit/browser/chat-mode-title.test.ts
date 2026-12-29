// When a chat in Chat mode gets its short title, and when the model isn't asked for one.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Browser } from 'wxt/browser';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import {
  startAssistantTurn,
  toModelMessages,
  type AssistantStatus,
  type Turn,
} from '../../../src/agent/conversation.ts';
import { CHAT_PORT, type BackgroundEvent, type PanelRequest } from '../../../src/agent/protocol.ts';
import { listenForChatPorts } from '../../../src/browser/chat-port.ts';
import { workerHolds } from '../../../src/browser/keep-alive.ts';
import {
  listHistory,
  loadChatTitle,
  saveConversation,
  type ConversationSource,
} from '../../../src/storage/history.ts';
import { updateSettings } from '../../../src/storage/settings.ts';
import { startMockLlmServer, type MockLlmServer } from '../../mock-llm/server.ts';

const TITLE = 'Otter families';
const never = new Promise<never>(() => undefined);

const user = (text: string): Turn => ({ id: text, role: 'user', text });
const reply = (id: string, status: AssistantStatus, content = 'Hm.'): Turn => ({
  ...startAssistantTurn(id, 0),
  status,
  content,
});

let llm: MockLlmServer;
let post: (request: PanelRequest) => void;
let events: BackgroundEvent[];

beforeEach(async () => {
  fakeBrowser.reset();
  llm = await startMockLlmServer();
  llm.setTitleReply({ content: TITLE });
  // Overloaded functions: the type of each spy is the callback form's.
  vi.spyOn(fakeBrowser.declarativeNetRequest, 'getDynamicRules').mockResolvedValue([] as never);
  vi.spyOn(fakeBrowser.declarativeNetRequest, 'updateDynamicRules').mockResolvedValue();
  await updateSettings({ server: { baseUrl: llm.url, apiKey: '', model: 'mock-text' } });

  events = [];
  const port = {
    name: CHAT_PORT,
    sender: { id: fakeBrowser.runtime.id, url: fakeBrowser.runtime.getURL('/sidepanel.html') },
    postMessage: (event: BackgroundEvent) => events.push(event),
    onMessage: {
      addListener: (listener: typeof post) => {
        post = listener;
      },
    },
    onDisconnect: { addListener: () => undefined },
  };
  vi.spyOn(fakeBrowser.runtime.onConnect, 'addListener').mockImplementation((connect) => {
    connect(port as unknown as Browser.runtime.Port);
  });
  listenForChatPorts();
});
afterEach(async () => {
  await llm.close();
});

let count = 0;
/** Sends the last of these turns as the panel does: saved with an empty reply first. */
async function send(turns: Turn[], source: ConversationSource = 'panel'): Promise<string> {
  const id = `r${String(++count)}`;
  await saveConversation('c1', [...turns, startAssistantTurn(id)], { source });
  post({ type: 'chat.start', id, messages: toModelMessages(turns), conversationId: 'c1' });
  return id;
}

const ended = (id: string, type: 'chat.done' | 'chat.error') =>
  vi.waitFor(() => {
    expect(events).toContainEqual(expect.objectContaining({ type, id }));
  });
/** Resolves once nothing keeps the worker alive: replies and title calls have ended. */
const idle = () =>
  vi.waitFor(() => {
    expect(workerHolds()).toBe(0);
  });
const askedAbout = () =>
  llm.titleRequests.map((r) => {
    const { messages } = r.body as { messages: { role: string; content: string }[] };
    return messages.filter((m) => m.role === 'user').map((m) => m.content);
  });
const shortTitle = async () => (await listHistory())[0]?.shortTitle;

describe('a chat in Chat mode', () => {
  it('gets a title after its first reply, and is asked for no other', async () => {
    llm.enqueue({ content: 'Mustelids.' }, { content: 'Yes.' });
    await ended(await send([user('What family are otters in?')]), 'chat.done');
    await idle();
    expect(askedAbout()).toEqual([['What family are otters in?']]);
    expect(await shortTitle()).toBe(TITLE);

    const next = [user('What family are otters in?'), reply('r', 'done'), user('Badgers too?')];
    await ended(await send(next), 'chat.done');
    await idle();
    expect(llm.titleRequests).toHaveLength(1);
    expect(await shortTitle()).toBe(TITLE);
  });

  it('is asked for no other after a call that brought none', async () => {
    llm.setTitleReply({ error: { status: 500, body: 'out of memory' } });
    llm.enqueue({ content: 'Mustelids.' });
    await ended(await send([user('Otters?')]), 'chat.done');
    await idle();
    expect(llm.titleRequests).toHaveLength(1);
    expect(await loadChatTitle('c1')).toEqual({ title: null });
    expect(await shortTitle()).toBeUndefined();
    expect(events.filter((e) => e.type === 'chat.error')).toEqual([]);
  });

  it.each<[string, AssistantStatus]>([
    ['was stopped', 'stopped'],
    ['failed', 'error'],
  ])(
    'whose first reply %s gets a title from its first message, after the next one',
    async (_, status) => {
      llm.enqueue({ content: 'Badgers are too.' });
      const turns = [user('What family are otters in?'), reply('r', status), user('And badgers?')];
      await ended(await send(turns), 'chat.done');
      await idle();
      expect(askedAbout()).toEqual([['What family are otters in?']]);
      expect(await shortTitle()).toBe(TITLE);
    },
  );

  it('is not asked for a title after a reply that fails', async () => {
    llm.enqueue({ error: { status: 500, body: 'out of memory' } });
    await ended(await send([user('Otters?')]), 'chat.error');
    await idle();
    expect(llm.titleRequests).toEqual([]);
    expect(await loadChatTitle('c1')).toBeNull();
  });

  it('is not asked for a title after a reply that is stopped', async () => {
    llm.enqueue({ hold: never });
    const id = await send([user('Otters?')]);
    await vi.waitFor(() => {
      expect(llm.requests.some((r) => r.path === '/v1/chat/completions')).toBe(true);
    });
    post({ type: 'chat.stop', id });
    await ended(id, 'chat.error');
    await idle();
    expect(llm.titleRequests).toEqual([]);
    expect(await loadChatTitle('c1')).toBeNull();
  });

  it.each<[string, Turn[], ConversationSource]>([
    // A chat from before chats had titles looks like this too.
    ['has had a reply before', [user('Otters?'), reply('r', 'done'), user('Badgers?')], 'panel'],
    [
      'began in Browse mode',
      [user('Otters?'), { ...startAssistantTurn('r', 0), status: 'error', steps: [] }, user('So?')],
      'panel',
    ],
    ['was started by a shortcut', [user('Otters?'), reply('r', 'error'), user('So?')], 'schedule'],
  ])('is not asked for a title when it %s', async (_, turns, source) => {
    llm.enqueue({ content: 'Yes.' });
    await ended(await send(turns, source), 'chat.done');
    await idle();
    expect(llm.titleRequests).toEqual([]);
  });

  it('keeps the worker alive until the title is there', async () => {
    const title = Promise.withResolvers<undefined>();
    llm.setTitleReply({ hold: title.promise, content: TITLE });
    llm.enqueue({ content: 'Mustelids.' });
    await ended(await send([user('Otters?')]), 'chat.done');
    await vi.waitFor(() => {
      expect(llm.titleRequests).toHaveLength(1);
    });
    expect(workerHolds()).toBe(1);
    title.resolve(undefined);
    await idle();
    expect(await shortTitle()).toBe(TITLE);
  });
});

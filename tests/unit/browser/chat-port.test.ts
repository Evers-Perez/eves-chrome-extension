// What a panel is told when a chat reply fails before the model is asked, from
// docs/design/copy-deck-panel.md.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Browser } from 'wxt/browser';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import { CHAT_PORT, type BackgroundEvent, type PanelRequest } from '../../../src/agent/protocol.ts';
import { listenForChatPorts } from '../../../src/browser/chat-port.ts';
import { updateSettings } from '../../../src/storage/settings.ts';

/** Opens a panel's port: sends requests, and collects the events it gets. */
function openPort() {
  const events: BackgroundEvent[] = [];
  let send: (request: PanelRequest) => void = () => undefined;
  const port = {
    name: CHAT_PORT,
    sender: { id: fakeBrowser.runtime.id, url: fakeBrowser.runtime.getURL('/sidepanel.html') },
    postMessage: (event: BackgroundEvent) => events.push(event),
    onMessage: {
      addListener: (listener: typeof send) => {
        send = listener;
      },
    },
    onDisconnect: { addListener: () => undefined },
  };
  vi.spyOn(fakeBrowser.runtime.onConnect, 'addListener').mockImplementation((connect) => {
    connect(port as unknown as Browser.runtime.Port);
  });
  listenForChatPorts();
  return {
    events,
    send: (request: PanelRequest) => {
      send(request);
    },
  };
}

beforeEach(async () => {
  fakeBrowser.reset();
  await updateSettings({ server: { baseUrl: 'http://localhost:1', apiKey: '', model: 'mock' } });
});

describe('a chat reply that fails before the model is asked', () => {
  it('puts a bare exception in parentheses after what to do', async () => {
    vi.spyOn(fakeBrowser.declarativeNetRequest, 'getDynamicRules').mockRejectedValue(
      new TypeError('Rules are gone'),
    );
    const { events, send } = openPort();
    send({ type: 'chat.start', id: 'r1', messages: [{ role: 'user', content: 'Hi' }] });
    await vi.waitFor(() => {
      expect(events).toEqual([
        {
          type: 'chat.error',
          id: 'r1',
          kind: 'unknown',
          message: "Eves couldn't finish the reply. Try again. (Rules are gone)",
        },
      ]);
    });
  });
});

describe('a reply the background no longer has', () => {
  it('says it was lost', async () => {
    const { events, send } = openPort();
    send({ type: 'agent.sync', ids: ['gone'] });
    await vi.waitFor(() => {
      expect(events).toEqual([
        {
          type: 'chat.error',
          id: 'gone',
          kind: 'interrupted',
          message: 'This reply was lost when the browser or extension restarted.',
        },
      ]);
    });
  });
});

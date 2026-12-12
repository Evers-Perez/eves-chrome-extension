// Background end of the side panel's chat port.
import { browser, type Browser } from 'wxt/browser';
import { runChat } from '../agent/chat.ts';
import { CHAT_PORT, type BackgroundEvent, type PanelRequest } from '../agent/protocol.ts';
import { loadSettings } from '../storage/settings.ts';

export function listenForChatPorts(): void {
  browser.runtime.onConnect.addListener((port) => {
    if (port.name !== CHAT_PORT) return;
    // Only the extension's own pages may open the port, not content scripts
    // running in web pages.
    const extensionOrigin = browser.runtime.getURL('/');
    if (port.sender?.id !== browser.runtime.id || !port.sender.url?.startsWith(extensionOrigin)) {
      port.disconnect();
      return;
    }
    handlePort(port);
  });
}

function handlePort(port: Browser.runtime.Port): void {
  const running = new Map<string, AbortController>();
  let connected = true;

  const emit = (event: BackgroundEvent) => {
    if (connected) port.postMessage(event);
  };

  port.onMessage.addListener((message: PanelRequest) => {
    switch (message.type) {
      case 'chat.start': {
        const controller = new AbortController();
        running.set(message.id, controller);
        void loadSettings()
          .then((settings) =>
            runChat({
              id: message.id,
              messages: message.messages,
              settings,
              signal: controller.signal,
              emit,
            }),
          )
          .finally(() => running.delete(message.id));
        break;
      }
      case 'chat.stop':
        running.get(message.id)?.abort();
        break;
    }
  });

  port.onDisconnect.addListener(() => {
    connected = false;
    for (const controller of running.values()) controller.abort();
    running.clear();
  });
}

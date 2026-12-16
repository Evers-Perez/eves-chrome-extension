// Background end of the side panel's port.
//
// Chat replies belong to the port that asked for them and stop when it
// disconnects. Agent runs outlive the panel; their events go to every open
// panel.
import { browser, type Browser } from 'wxt/browser';
import { runChat } from '../agent/chat.ts';
import { CHAT_PORT, type BackgroundEvent, type PanelRequest } from '../agent/protocol.ts';
import { loadSettings } from '../storage/settings.ts';
import { listSkills } from '../storage/skills.ts';
import { listFiles, pinnedFiles } from '../storage/files.ts';
import { agentRunSnapshot, resolveApproval, startAgentRun, stopAgentRun } from './agent-runner.ts';
import { ensureServerOriginRule } from './server-origin.ts';

const ports = new Set<Browser.runtime.Port>();

/** Sends an event to every open panel. */
export function broadcast(event: BackgroundEvent): void {
  for (const port of ports) port.postMessage(event);
}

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
  const chats = new Map<string, AbortController>();
  ports.add(port);

  const emit = (event: BackgroundEvent) => {
    if (ports.has(port)) port.postMessage(event);
  };

  port.onMessage.addListener((message: PanelRequest) => {
    switch (message.type) {
      case 'chat.start': {
        const controller = new AbortController();
        chats.set(message.id, controller);
        void loadSettings()
          .then(async (settings) => {
            await ensureServerOriginRule(settings.server.baseUrl);
            return settings;
          })
          .then(async (settings) =>
            runChat({
              id: message.id,
              messages: message.messages,
              settings,
              signal: controller.signal,
              emit,
              skills: (await listSkills()).filter((s) => s.enabled),
              pinnedFiles: pinnedFiles(await listFiles()),
              ...(message.skills ? { invoked: message.skills } : {}),
              ...(message.saveSkill ? { offerSave: true } : {}),
            }),
          )
          .catch((err: unknown) => {
            emit({
              type: 'chat.error',
              id: message.id,
              kind: 'unknown',
              message: err instanceof Error ? err.message : String(err),
            });
          })
          .finally(() => chats.delete(message.id));
        break;
      }
      case 'chat.stop':
        chats.get(message.id)?.abort();
        stopAgentRun(message.id);
        break;
      case 'agent.start':
        void startAgentRun(message.id, message.messages, broadcast, {
          ...(message.conversationId ? { conversationId: message.conversationId } : {}),
          ...(message.startUrl ? { startUrl: message.startUrl } : {}),
          ...(message.tabId !== undefined ? { tabId: message.tabId } : {}),
          ...(message.sessionKey ? { sessionKey: message.sessionKey } : {}),
          ...(message.files ? { files: message.files } : {}),
          ...(message.skills ? { invokedSkills: message.skills } : {}),
        });
        break;
      case 'agent.approve':
        resolveApproval(message.id, message.approvalId, message.decision);
        break;
      case 'agent.sync':
        for (const id of message.ids) {
          void agentRunSnapshot(id).then((turn) => {
            if (turn) {
              emit({ type: 'agent.snapshot', id, turn });
            } else {
              emit({
                type: 'chat.error',
                id,
                kind: 'interrupted',
                message: 'This run was lost when the browser or extension restarted.',
              });
            }
          });
        }
        break;
    }
  });

  port.onDisconnect.addListener(() => {
    ports.delete(port);
    for (const controller of chats.values()) controller.abort();
    chats.clear();
  });
}

// Background end of the side panel's port.
//
// Chat replies and agent runs both outlive the panel that started them, and
// their events go to every open panel (each shows only its own turns). A chat
// reply that ends after its panel closed is saved to the panel's session and
// the history; a reopened panel asks for its state with agent.sync.
import { browser, type Browser } from 'wxt/browser';
import { runChat } from '../agent/chat.ts';
import { applyToTurn, startAssistantTurn, type AssistantTurn } from '../agent/conversation.ts';
import { updateTurnInHistory } from '../storage/history.ts';
import { loadSession, saveSession } from '../storage/tab-sessions.ts';
import { holdWorker } from './keep-alive.ts';
import { CHAT_PORT, type BackgroundEvent, type PanelRequest } from '../agent/protocol.ts';
import { loadSettings } from '../storage/settings.ts';
import { listSkills } from '../storage/skills.ts';
import { listFiles, pinnedFiles } from '../storage/files.ts';
import { agentRunSnapshot, resolveApproval, startAgentRun, stopAgentRun } from './agent-runner.ts';
import { ensureServerOriginRule } from './server-origin.ts';

const ports = new Set<Browser.runtime.Port>();

interface ActiveChat {
  controller: AbortController;
  turn: AssistantTurn;
  /** The panel that asked; null once it has closed. */
  port: Browser.runtime.Port | null;
  conversationId?: string;
  sessionKey?: string;
}

const chats = new Map<string, ActiveChat>();

/** Saves a reply that finished after its panel closed. */
async function saveOrphanedReply(chat: ActiveChat): Promise<void> {
  const { turn, sessionKey, conversationId } = chat;
  if (sessionKey) {
    const session = await loadSession(sessionKey);
    if (session && session.conversationId === conversationId) {
      await saveSession(sessionKey, {
        ...session,
        turns: session.turns.map((t) => (t.id === turn.id ? turn : t)),
        writer: 'background',
      });
    }
  }
  if (conversationId) await updateTurnInHistory(conversationId, turn).catch(() => undefined);
}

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
  ports.add(port);

  const emit = (event: BackgroundEvent) => {
    if (ports.has(port)) port.postMessage(event);
  };

  port.onMessage.addListener((message: PanelRequest) => {
    switch (message.type) {
      case 'chat.start': {
        const controller = new AbortController();
        const chat: ActiveChat = {
          controller,
          turn: startAssistantTurn(message.id),
          port,
          ...(message.conversationId ? { conversationId: message.conversationId } : {}),
          ...(message.sessionKey ? { sessionKey: message.sessionKey } : {}),
        };
        chats.set(message.id, chat);
        const releaseWorker = holdWorker();
        const emitChat = (event: BackgroundEvent) => {
          chat.turn = applyToTurn(chat.turn, event);
          broadcast(event);
        };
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
              emit: emitChat,
              skills: (await listSkills()).filter((s) => s.enabled),
              pinnedFiles: pinnedFiles(await listFiles()),
              ...(message.skills ? { invoked: message.skills } : {}),
              ...(message.saveSkill ? { offerSave: true } : {}),
            }),
          )
          .catch((err: unknown) => {
            emitChat({
              type: 'chat.error',
              id: message.id,
              kind: 'unknown',
              message: err instanceof Error ? err.message : String(err),
            });
          })
          .finally(async () => {
            chats.delete(message.id);
            if (!chat.port) await saveOrphanedReply(chat);
            releaseWorker();
          });
        break;
      }
      case 'chat.stop':
        chats.get(message.id)?.controller.abort();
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
          const chat = chats.get(id);
          if (chat) {
            emit({ type: 'agent.snapshot', id, turn: chat.turn });
            continue;
          }
          void agentRunSnapshot(id).then((turn) => {
            if (turn) {
              emit({ type: 'agent.snapshot', id, turn });
            } else {
              emit({
                type: 'chat.error',
                id,
                kind: 'interrupted',
                message: 'This reply was lost when the browser or extension restarted.',
              });
            }
          });
        }
        break;
    }
  });

  port.onDisconnect.addListener(() => {
    ports.delete(port);
    // Its replies go on; they are saved when they end.
    for (const chat of chats.values()) if (chat.port === port) chat.port = null;
  });
}

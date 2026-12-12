// Chat state for the side panel: talks to the background over a port and
// keeps the conversation in session storage, so it survives closing and
// reopening the panel (but not a browser restart).
import { useCallback, useEffect, useRef, useState } from 'react';
import { browser, type Browser } from 'wxt/browser';
import { storage } from 'wxt/utils/storage';
import {
  applyEvent,
  failStreaming,
  isAgentTurn,
  isStreaming,
  newId,
  runningAgentIds,
  startAssistantTurn,
  toModelMessages,
  type AssistantTurn,
  type PageContext,
  type Turn,
} from '../../agent/conversation.ts';
import { CHAT_PORT, type BackgroundEvent, type PanelRequest } from '../../agent/protocol.ts';
import type { ApprovalDecision } from '../../permissions/gate.ts';
import type { PanelMode } from '../../storage/settings.ts';

const conversationItem = storage.defineItem<Turn[]>('session:conversation', { fallback: [] });

export function useChat() {
  const [turns, setTurns] = useState<Turn[]>([]);
  const [loaded, setLoaded] = useState(false);
  const portRef = useRef<Browser.runtime.Port | null>(null);
  // The latest turns, for event handlers (updaters must stay free of effects).
  const turnsRef = useRef<Turn[]>(turns);
  useEffect(() => {
    turnsRef.current = turns;
  }, [turns]);

  // Save the conversation. New turns, steps and status changes are saved at
  // once (the panel can close any moment); streamed tokens at most once a
  // second.
  const streaming = isStreaming(turns);
  const structure = turns
    .map((t) =>
      t.role === 'assistant' ? `${t.id}:${t.status}:${String(t.steps?.length ?? 0)}` : t.id,
    )
    .join('|');
  const savedStructure = useRef('');
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    if (!loaded) return;
    if (structure !== savedStructure.current || !streaming) {
      savedStructure.current = structure;
      void conversationItem.setValue(turns);
      return;
    }
    saveTimer.current ??= setTimeout(() => {
      saveTimer.current = null;
      void conversationItem.setValue(turnsRef.current);
    }, 1000);
  }, [turns, loaded, streaming, structure]);

  useEffect(
    () => () => {
      portRef.current?.disconnect();
    },
    [],
  );

  const getPort = useCallback((): Browser.runtime.Port => {
    if (portRef.current) return portRef.current;
    const port = browser.runtime.connect({ name: CHAT_PORT });
    port.onMessage.addListener((event: BackgroundEvent) => {
      setTurns((cur) => applyEvent(cur, event));
    });
    port.onDisconnect.addListener(() => {
      portRef.current = null;
      setTurns((cur) => failStreaming(cur, 'Lost the connection to the extension. Try again.'));
      // Agent runs live in the background; ask what became of them.
      const ids = runningAgentIds(turnsRef.current);
      if (ids.length > 0)
        setTimeout(() => connectRef.current?.().postMessage({ type: 'agent.sync', ids }), 500);
    });
    portRef.current = port;
    return port;
  }, []);
  const connectRef = useRef<(() => Browser.runtime.Port) | null>(null);
  useEffect(() => {
    connectRef.current = getPort;
  }, [getPort]);

  useEffect(() => {
    void conversationItem.getValue().then((saved) => {
      // A chat reply that was streaming when the panel closed was stopped
      // with it; agent runs keep going in the background, so resync them.
      const turns = failStreaming(saved, 'Stopped when the panel closed.');
      turnsRef.current = turns;
      setTurns(turns);
      setLoaded(true);
      const ids = runningAgentIds(turns);
      if (ids.length > 0) getPort().postMessage({ type: 'agent.sync', ids });
    });
  }, [getPort]);

  const post = useCallback(
    (request: PanelRequest) => {
      getPort().postMessage(request);
    },
    [getPort],
  );

  const send = useCallback(
    (text: string, options: { page?: PageContext; mode?: PanelMode } = {}) => {
      const { page, mode = 'chat' } = options;
      const user: Turn = { id: newId(), role: 'user', text, ...(page ? { page } : {}) };
      const reply: AssistantTurn = {
        ...startAssistantTurn(newId()),
        ...(mode === 'browse' ? { steps: [] } : {}),
      };
      const next = [...turnsRef.current, user];
      turnsRef.current = [...next, reply];
      setTurns(turnsRef.current);
      post({
        type: mode === 'browse' ? 'agent.start' : 'chat.start',
        id: reply.id,
        messages: toModelMessages(next),
      });
    },
    [post],
  );

  const stop = useCallback(() => {
    for (const t of turns) {
      if (t.role === 'assistant' && t.status === 'streaming') post({ type: 'chat.stop', id: t.id });
    }
  }, [turns, post]);

  /** Sends the last user message again, replacing the failed reply. */
  const retry = useCallback(() => {
    const cur = turnsRef.current;
    const lastUser = cur.findLastIndex((t) => t.role === 'user');
    if (lastUser === -1) return;
    const failed = cur[lastUser + 1];
    const agent = failed !== undefined && isAgentTurn(failed);
    const kept = cur.slice(0, lastUser + 1);
    const reply: AssistantTurn = {
      ...startAssistantTurn(newId()),
      ...(agent ? { steps: [] } : {}),
    };
    turnsRef.current = [...kept, reply];
    setTurns(turnsRef.current);
    post({
      type: agent ? 'agent.start' : 'chat.start',
      id: reply.id,
      messages: toModelMessages(kept),
    });
  }, [post]);

  const approve = useCallback(
    (id: string, approvalId: string, decision: ApprovalDecision) => {
      post({ type: 'agent.approve', id, approvalId, decision });
    },
    [post],
  );

  const clear = useCallback(() => {
    stop();
    turnsRef.current = [];
    setTurns([]);
  }, [stop]);

  return { turns, loaded, streaming, send, stop, retry, clear, approve };
}

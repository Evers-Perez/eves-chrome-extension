// Chat state for the side panel: talks to the background over a port and
// keeps the conversation in session storage, so it survives closing and
// reopening the panel (but not a browser restart).
import { useCallback, useEffect, useRef, useState } from 'react';
import { browser, type Browser } from 'wxt/browser';
import { storage } from 'wxt/utils/storage';
import {
  applyEvent,
  failStreaming,
  isStreaming,
  newId,
  startAssistantTurn,
  toModelMessages,
  type PageContext,
  type Turn,
} from '../../agent/conversation.ts';
import { CHAT_PORT, type BackgroundEvent, type PanelRequest } from '../../agent/protocol.ts';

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

  useEffect(() => {
    void conversationItem.getValue().then((saved) => {
      // A reply that was streaming when the panel closed was stopped.
      setTurns(failStreaming(saved, 'Stopped when the panel closed.'));
      setLoaded(true);
    });
  }, []);

  // Save after every change except streamed tokens, which arrive too often.
  const streaming = isStreaming(turns);
  useEffect(() => {
    if (loaded && !streaming) void conversationItem.setValue(turns);
  }, [turns, loaded, streaming]);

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
    });
    portRef.current = port;
    return port;
  }, []);

  const post = useCallback(
    (request: PanelRequest) => {
      getPort().postMessage(request);
    },
    [getPort],
  );

  const send = useCallback(
    (text: string, page?: PageContext) => {
      const user: Turn = { id: newId(), role: 'user', text, ...(page ? { page } : {}) };
      const reply = startAssistantTurn(newId());
      const next = [...turnsRef.current, user];
      turnsRef.current = [...next, reply];
      setTurns(turnsRef.current);
      post({ type: 'chat.start', id: reply.id, messages: toModelMessages(next) });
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
    const kept = cur.slice(0, lastUser + 1);
    const reply = startAssistantTurn(newId());
    turnsRef.current = [...kept, reply];
    setTurns(turnsRef.current);
    post({ type: 'chat.start', id: reply.id, messages: toModelMessages(kept) });
  }, [post]);

  const clear = useCallback(() => {
    stop();
    turnsRef.current = [];
    setTurns([]);
  }, [stop]);

  return { turns, loaded, streaming, send, stop, retry, clear };
}

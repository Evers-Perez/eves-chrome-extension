// Chat state for the side panel: talks to the background over a port and
// keeps the conversation in session storage, so it survives closing and
// reopening the panel (but not a browser restart). Each tab's panel has its
// own conversation (src/storage/tab-sessions.ts).
import { useCallback, useEffect, useRef, useState } from 'react';
import { browser, type Browser } from 'wxt/browser';
import {
  applyEvent,
  compactTurns,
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
import { mentionsSkills, type InvokedSkill } from '../../agent/skills.ts';
import { uploadable, type Attachment } from '../../files/attachments.ts';
import type { ApprovalDecision } from '../../permissions/gate.ts';
import { loadConversation, saveConversation } from '../../storage/history.ts';
import type { PanelMode } from '../../storage/settings.ts';
import {
  DEFAULT_SESSION,
  loadSession,
  resolveSessionKey,
  saveSession,
  watchSession,
} from '../../storage/tab-sessions.ts';

/** Files from the conversation that a browse task can upload to a page. */
function filesIn(turns: Turn[]) {
  return uploadable(turns.flatMap((t) => (t.role === 'user' ? (t.attachments ?? []) : [])));
}

/** Skills the user chose in the conversation. */
function skillsIn(turns: Turn[]): string[] {
  return [...new Set(turns.flatMap((t) => (t.role === 'user' && t.skill ? [t.skill.name] : [])))];
}

/** Whether the user wrote about skills, so chat may save one. */
function saveSkillIn(turns: Turn[]): boolean {
  return mentionsSkills(turns.flatMap((t) => (t.role === 'user' ? [t.text] : [])));
}

/**
 * `vision`: whether the model can see attached images. `tabId`: the tab the
 * panel belongs to, whose conversation it shows; null for the panel page
 * opened in a tab of its own.
 */
export function useChat(
  options: { vision: boolean; tabId?: number | null } = { vision: false, tabId: null },
) {
  const tabId = options.tabId ?? null;
  const visionRef = useRef(options.vision);
  useEffect(() => {
    visionRef.current = options.vision;
  }, [options.vision]);
  const [turns, setTurns] = useState<Turn[]>([]);
  const [loaded, setLoaded] = useState(false);
  const portRef = useRef<Browser.runtime.Port | null>(null);
  // Which saved conversation the panel shows; a new chat gets a new id.
  const conversationIdRef = useRef('');
  // The session it is kept in: this tab's, or the one of the run that opened it.
  const sessionKeyRef = useRef(DEFAULT_SESSION);
  // Tells this panel's saves apart from those of another panel on the same session.
  const writerRef = useRef(newId());
  // Turns taken from another writer, which need no saving back.
  const adoptedRef = useRef<Turn[] | null>(null);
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
  const saveToSession = useCallback((saved: Turn[]) => {
    void saveSession(sessionKeyRef.current, {
      conversationId: conversationIdRef.current,
      turns: saved,
      writer: writerRef.current,
    });
  }, []);
  useEffect(() => {
    if (!loaded) return;
    if (adoptedRef.current === turns) {
      savedStructure.current = structure;
      return;
    }
    if (structure !== savedStructure.current || !streaming) {
      savedStructure.current = structure;
      const saved = compactTurns(turns);
      saveToSession(saved);
      void saveConversation(conversationIdRef.current, saved);
      return;
    }
    saveTimer.current ??= setTimeout(() => {
      saveTimer.current = null;
      saveToSession(compactTurns(turnsRef.current));
    }, 1000);
  }, [turns, loaded, streaming, structure, saveToSession]);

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

  /** Shows saved turns: stops chat replies that were cut off, resyncs agent runs. */
  const show = useCallback(
    (saved: Turn[]) => {
      // A chat reply that was streaming when the panel closed was stopped
      // with it; agent runs keep going in the background, so resync them.
      const turns = failStreaming(saved, 'Stopped when the panel closed.');
      turnsRef.current = turns;
      setTurns(turns);
      const ids = runningAgentIds(turns);
      if (ids.length > 0) getPort().postMessage({ type: 'agent.sync', ids });
    },
    [getPort],
  );

  useEffect(() => {
    let unwatch: (() => void) | undefined;
    const effect = { cancelled: false };
    // A notification can open the panel page on a saved conversation.
    const requested = new URLSearchParams(location.search).get('conversation');
    void (async () => {
      const key = tabId !== null ? await resolveSessionKey(tabId) : DEFAULT_SESSION;
      const [session, opened] = await Promise.all([
        loadSession(key),
        requested ? loadConversation(requested) : Promise.resolve(null),
      ]);
      if (effect.cancelled) return;
      sessionKeyRef.current = key;
      if (requested && opened) {
        conversationIdRef.current = requested;
        show(opened);
      } else {
        conversationIdRef.current = session?.conversationId ?? newId();
        show(session?.turns ?? []);
      }
      setLoaded(true);
      // Another panel on the same session (one on a tab the run opened) or
      // the background may save it too; show what they saved.
      unwatch = watchSession(key, (next) => {
        if (!next || next.writer === writerRef.current) return;
        // A chat reply streaming into this panel is newer than any copy.
        const chatting = turnsRef.current.some(
          (t) => t.role === 'assistant' && t.status === 'streaming' && !isAgentTurn(t),
        );
        if (chatting) return;
        conversationIdRef.current = next.conversationId;
        adoptedRef.current = next.turns;
        turnsRef.current = next.turns;
        setTurns(next.turns);
      });
    })();
    return () => {
      effect.cancelled = true;
      unwatch?.();
    };
  }, [show, tabId]);

  /** Where a browse task runs: the panel's tab, in its session. */
  const target = useCallback(
    () => (tabId !== null ? { tabId, sessionKey: sessionKeyRef.current } : {}),
    [tabId],
  );

  const post = useCallback(
    (request: PanelRequest) => {
      getPort().postMessage(request);
    },
    [getPort],
  );

  const send = useCallback(
    (
      text: string,
      options: {
        page?: PageContext;
        mode?: PanelMode;
        shortcut?: string;
        startUrl?: string;
        attachments?: Attachment[];
        skill?: InvokedSkill;
      } = {},
    ) => {
      const { page, mode = 'chat', shortcut, startUrl, attachments, skill } = options;
      const user: Turn = {
        id: newId(),
        role: 'user',
        text,
        ...(page ? { page } : {}),
        ...(shortcut ? { shortcut } : {}),
        ...(attachments?.length ? { attachments } : {}),
        ...(skill ? { skill } : {}),
      };
      const reply: AssistantTurn = {
        ...startAssistantTurn(newId()),
        ...(mode === 'browse' ? { steps: [] } : {}),
      };
      const next = [...turnsRef.current, user];
      turnsRef.current = [...next, reply];
      setTurns(turnsRef.current);
      const messages = toModelMessages(next, { vision: visionRef.current });
      const files = filesIn(next);
      const skills = skillsIn(next);
      const extra = skills.length ? { skills } : {};
      post(
        mode === 'browse'
          ? {
              type: 'agent.start',
              id: reply.id,
              messages,
              conversationId: conversationIdRef.current,
              ...target(),
              ...(startUrl ? { startUrl } : {}),
              ...(files.length ? { files } : {}),
              ...extra,
            }
          : {
              type: 'chat.start',
              id: reply.id,
              messages,
              ...extra,
              ...(saveSkillIn(next) ? { saveSkill: true } : {}),
            },
      );
    },
    [post, target],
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
    const messages = toModelMessages(kept, { vision: visionRef.current });
    const files = filesIn(kept);
    const skills = skillsIn(kept);
    const extra = skills.length ? { skills } : {};
    post(
      agent
        ? {
            type: 'agent.start',
            id: reply.id,
            messages,
            conversationId: conversationIdRef.current,
            ...target(),
            ...(files.length ? { files } : {}),
            ...extra,
          }
        : {
            type: 'chat.start',
            id: reply.id,
            messages,
            ...extra,
            ...(saveSkillIn(kept) ? { saveSkill: true } : {}),
          },
    );
  }, [post, target]);

  const approve = useCallback(
    (id: string, approvalId: string, decision: ApprovalDecision) => {
      post({ type: 'agent.approve', id, approvalId, decision });
    },
    [post],
  );

  const switchTo = useCallback(
    async (id: string, turns: Turn[]) => {
      stop();
      // Save what is on screen first, so its last state is in the history.
      await saveConversation(conversationIdRef.current, compactTurns(turnsRef.current));
      conversationIdRef.current = id;
      savedStructure.current = '';
      show(turns);
    },
    [stop, show],
  );

  /** Starts a new conversation; the current one stays in the history. */
  const clear = useCallback(() => {
    void switchTo(newId(), []);
  }, [switchTo]);

  /** Opens a saved conversation. */
  const open = useCallback(
    async (id: string) => {
      const turns = await loadConversation(id);
      if (turns) await switchTo(id, turns);
    },
    [switchTo],
  );

  return {
    turns,
    loaded,
    streaming,
    send,
    stop,
    retry,
    clear,
    open,
    approve,
    conversationId: conversationIdRef,
  };
}

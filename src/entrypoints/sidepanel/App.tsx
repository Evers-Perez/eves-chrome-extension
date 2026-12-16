import { useEffect, useRef, useState } from 'react';
import { browser } from 'wxt/browser';
import { estimateTokens } from '../../agent/budget.ts';
import { toModelMessages, type PageContext } from '../../agent/conversation.ts';
import { resolveModes } from '../../agent/modes.ts';
import { attachmentTokens, fileBudgetChars, fitAttachments } from '../../files/attachments.ts';
import { getOllamaCapabilities } from '../../providers/ollama.ts';
import { getTargetTab, readPage } from '../../browser/page-text.ts';
import { ensureServerOriginRule } from '../../browser/server-origin.ts';
import { listModels } from '../../providers/openai.ts';
import {
  isConfigured,
  loadSettings,
  updateSettings,
  watchSettings,
  type Settings,
} from '../../storage/settings.ts';
import { isAgentTurn } from '../../agent/conversation.ts';
import { listShortcuts, watchShortcuts, type Shortcut } from '../../storage/shortcuts.ts';
import { listSkills, watchSkills, type Skill } from '../../storage/skills.ts';
import { listFiles, watchFiles, type SavedFile } from '../../storage/files.ts';
import { SavedFiles } from '../../ui/SavedFiles.tsx';
import { invokedSkill } from '../../agent/skills.ts';
import type { DemoStep } from '../../workflows/demo.ts';
import {
  DEMO_START,
  DEMO_STOP,
  demoItem,
  type DemoRecording,
} from '../../workflows/demo-recorder.ts';
import { AttachmentChips, useAttachments } from './Attachments.tsx';
import { Composer } from './Composer.tsx';
import { DemoDraft } from './DemoDraft.tsx';
import { History } from './History.tsx';
import { Message } from './Message.tsx';
import { PanelView } from './PanelView.tsx';
import { RunningTasks } from './RunningTasks.tsx';
import { useChat } from './useChat.ts';
import { panelTabId } from '../../storage/tab-sessions.ts';
import './sidepanel.css';

/** The tab this panel belongs to; null when the panel page is open in a tab of its own. */
const PANEL_TAB = panelTabId(location.search);

/** The page the conversation is about: the panel's tab, or the one the user is on. */
async function targetTab() {
  if (PANEL_TAB === null) return getTargetTab();
  return browser.tabs.get(PANEL_TAB).catch(() => undefined);
}

function openSettings() {
  void browser.runtime.openOptionsPage();
}

function ModelPicker({ settings }: { settings: Settings }) {
  const [models, setModels] = useState<string[]>([]);
  const { baseUrl, apiKey, model } = settings.server;

  useEffect(() => {
    const controller = new AbortController();
    ensureServerOriginRule(baseUrl)
      .then(() => listModels({ baseUrl, apiKey }, controller.signal))
      .then(setModels)
      .catch(() => undefined);
    return () => {
      controller.abort();
    };
  }, [baseUrl, apiKey]);

  const options = models.includes(model) ? models : [model, ...models];
  return (
    <select
      className="model-picker"
      aria-label="Model"
      value={model}
      onChange={(e) => void updateSettings({ server: { model: e.target.value } })}
    >
      {options.map((m) => (
        <option key={m} value={m}>
          {m}
        </option>
      ))}
    </select>
  );
}

/**
 * Ask or Auto for browse mode. Auto lets the agent act without asking on
 * sites you haven't set; it is the "Other sites" permission in the settings.
 * Blocked sites stay blocked, and risky actions are still confirmed.
 */
function ApprovalSwitch({ settings }: { settings: Settings }) {
  const current = settings.permissions.defaultPolicy;
  return (
    <div className="mode-switch approval-switch" role="radiogroup" aria-label="Approvals">
      {(['ask', 'allow'] as const).map((policy) => (
        <button
          key={policy}
          type="button"
          role="radio"
          aria-checked={current === policy}
          className={policy === 'allow' ? 'auto' : undefined}
          title={
            policy === 'ask'
              ? 'Ask before clicking, typing or pressing keys on sites you have not allowed'
              : 'Act without asking on sites you have not set. Blocked sites stay blocked, and risky actions are still confirmed if that setting is on.'
          }
          onClick={() => void updateSettings({ permissions: { defaultPolicy: policy } })}
        >
          {policy === 'ask' ? 'Ask' : 'Auto'}
        </button>
      ))}
    </div>
  );
}

/** Whether the chosen model can see images, from the server and the settings. */
function useVision(settings: Settings | null): boolean {
  const [caps, setCaps] = useState<{
    key: string;
    value: Awaited<ReturnType<typeof getOllamaCapabilities>>;
  } | null>(null);
  const server = settings?.server;
  const key = server ? `${server.baseUrl}|${server.model}` : '';
  useEffect(() => {
    if (!server?.model) return;
    const controller = new AbortController();
    getOllamaCapabilities(server, server.model, controller.signal)
      .then((value) => {
        setCaps({ key, value });
      })
      .catch(() => undefined);
    return () => {
      controller.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- key covers the server fields used
  }, [key]);
  if (!settings) return false;
  return resolveModes(settings.agent, caps?.key === key ? caps.value : null).vision;
}

function hasFiles(e: React.DragEvent): boolean {
  return e.dataTransfer.types.includes('Files');
}

export function App() {
  const [settings, setSettings] = useState<Settings | null>(null);
  const vision = useVision(settings);
  const chat = useChat({ vision, tabId: PANEL_TAB });
  const attachments = useAttachments();
  const [dragging, setDragging] = useState(false);
  const listRef = useRef<HTMLDivElement>(null);
  // "Ask about this page": attach the current tab's text to the next message.
  const [attachPage, setAttachPage] = useState(false);
  const [pageTitle, setPageTitle] = useState('');
  const [pageError, setPageError] = useState<string | null>(null);
  // A view shown over the chat, such as History.
  const [view, setView] = useState<'history' | 'files' | null>(null);
  // Where focus goes when the view closes: the button that opened it, or the
  // message box after picking a conversation.
  const viewOpener = useRef<HTMLElement | null>(null);
  const focusAfterClose = useRef<'opener' | 'composer' | null>(null);
  const [shortcuts, setShortcuts] = useState<Shortcut[]>([]);
  const [skills, setSkills] = useState<Skill[]>([]);
  const [savedFiles, setSavedFiles] = useState<SavedFile[]>([]);
  const [recording, setRecording] = useState<DemoRecording | null>(null);
  const [demoSteps, setDemoSteps] = useState<DemoStep[] | null>(null);

  useEffect(() => {
    void demoItem.getValue().then(setRecording);
    return demoItem.watch(setRecording);
  }, []);

  async function startRecording() {
    setPageError(null);
    const answer = await browser.runtime.sendMessage<
      { type: string },
      { ok: true } | { ok: false; error: string }
    >({ type: DEMO_START, ...(PANEL_TAB !== null ? { tabId: PANEL_TAB } : {}) });
    if (!answer.ok) setPageError(answer.error);
  }

  async function stopRecording() {
    const answer = await browser.runtime.sendMessage<{ type: string }, { steps: DemoStep[] }>({
      type: DEMO_STOP,
    });
    setView(null);
    setDemoSteps(answer.steps);
  }

  useEffect(() => {
    void listShortcuts().then(setShortcuts);
    return watchShortcuts(setShortcuts);
  }, []);

  useEffect(() => {
    void listSkills().then(setSkills);
    return watchSkills(setSkills);
  }, []);

  useEffect(() => {
    void listFiles().then(setSavedFiles);
    return watchFiles(setSavedFiles);
  }, []);

  useEffect(() => {
    void loadSettings().then(setSettings);
    return watchSettings(setSettings);
  }, []);

  // Follow the reply as it streams, unless the user has scrolled up.
  const lastTurn = chat.turns.at(-1);
  const lastLength =
    lastTurn?.role === 'assistant' ? lastTurn.content.length + lastTurn.reasoning.length : 0;
  useEffect(() => {
    const el = listRef.current;
    if (!el) return;
    const nearBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 120;
    if (nearBottom) el.scrollTop = el.scrollHeight;
  }, [chat.turns.length, lastLength]);

  useEffect(() => {
    if (view !== null) return;
    const target = focusAfterClose.current;
    focusAfterClose.current = null;
    if (target === 'opener') viewOpener.current?.focus();
    if (target === 'composer') {
      document.querySelector<HTMLTextAreaElement>('.composer textarea')?.focus();
    }
  }, [view]);

  function closeView(focus: 'opener' | 'composer' = 'opener') {
    focusAfterClose.current = focus;
    setView(null);
  }

  /** Opens a view from its header button, or closes it when it is open. */
  function toggleView(name: 'history' | 'files', button: HTMLElement) {
    if (view === name) {
      closeView();
      return;
    }
    viewOpener.current = button;
    setView(name);
  }

  if (!settings || !chat.loaded) return null;
  const configured = isConfigured(settings);
  const lastIndex = chat.turns.length - 1;
  const budget = settings.pageTextBudget;
  const contextBudget = settings.agent.contextBudget;
  const files = fitAttachments(attachments.files, fileBudgetChars(contextBudget));
  const blindImages = files.filter((f) => f.kind === 'image' && !vision);
  // Warn when the files and the conversation so far would not fit.
  const filesTokens = files.reduce((n, f) => n + attachmentTokens(f, vision), 0);
  const pendingTokens =
    files.length > 0 ? filesTokens + estimateTokens(toModelMessages(chat.turns)) : 0;

  async function toggleAttach() {
    setPageError(null);
    if (attachPage) {
      setAttachPage(false);
      return;
    }
    const tab = await targetTab();
    setPageTitle(tab?.title ?? tab?.url ?? '');
    setAttachPage(true);
  }

  async function send(text: string, withPage = attachPage, skill?: Skill): Promise<boolean> {
    setPageError(null);
    let page: PageContext | undefined;
    if (withPage) {
      try {
        const tab = await targetTab();
        if (!tab) throw new Error('No web page is open.');
        page = await readPage(tab, budget);
      } catch (err) {
        setPageError(err instanceof Error ? err.message : String(err));
        return false;
      }
    }
    chat.send(text, {
      ...(page ? { page } : {}),
      ...(files.length ? { attachments: files } : {}),
      ...(skill ? { skill: invokedSkill(skill) } : {}),
      mode: settings?.mode ?? 'chat',
    });
    setAttachPage(false);
    attachments.clear();
    return true;
  }

  const browse = settings.mode === 'browse';

  return (
    <div
      className={`panel${dragging ? ' dropping' : ''}`}
      onDragOver={(e) => {
        if (!configured || view !== null || !hasFiles(e)) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = 'copy';
        setDragging(true);
      }}
      onDragLeave={(e) => {
        if (e.relatedTarget === null || !e.currentTarget.contains(e.relatedTarget as Node)) {
          setDragging(false);
        }
      }}
      onDrop={(e) => {
        setDragging(false);
        if (!configured || view !== null || !hasFiles(e)) return;
        e.preventDefault();
        void attachments.add([...e.dataTransfer.files]);
      }}
    >
      <header className="panel-header">
        {configured ? <ModelPicker settings={settings} /> : <span className="title">Eves</span>}
        <div className="header-actions">
          {configured && (
            <div className="mode-switch" role="radiogroup" aria-label="Mode">
              {(['chat', 'browse'] as const).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  role="radio"
                  aria-checked={settings.mode === mode}
                  title={
                    mode === 'chat'
                      ? 'Chat with the model'
                      : 'Let the model read and navigate pages to do a task'
                  }
                  onClick={() => void updateSettings({ mode })}
                >
                  {mode === 'chat' ? 'Chat' : 'Browse'}
                </button>
              ))}
            </div>
          )}
          <button
            type="button"
            className="ghost icon"
            title="New chat"
            aria-label="New chat"
            disabled={chat.turns.length === 0 && view === null}
            onClick={() => {
              setView(null);
              chat.clear();
            }}
          >
            ＋
          </button>
          <button
            type="button"
            className="ghost icon"
            title="Saved files"
            aria-label="Files"
            aria-pressed={view === 'files'}
            onClick={(e) => {
              toggleView('files', e.currentTarget);
            }}
          >
            <svg viewBox="0 0 24 24" width="17" height="17" aria-hidden="true">
              <path
                d="M3.5 6.5a2 2 0 012-2h4l2 2.5h7a2 2 0 012 2v8.5a2 2 0 01-2 2h-13a2 2 0 01-2-2z"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.7"
                strokeLinejoin="round"
              />
            </svg>
          </button>
          <button
            type="button"
            className="ghost icon"
            title="History"
            aria-label="History"
            aria-pressed={view === 'history'}
            onClick={(e) => {
              toggleView('history', e.currentTarget);
            }}
          >
            ☰
          </button>
          <button
            type="button"
            className="ghost icon"
            title="Settings"
            aria-label="Settings"
            onClick={openSettings}
          >
            ⚙
          </button>
        </div>
      </header>

      <div className="panel-body">
        <div className="chat" inert={view !== null}>
          {configured && <RunningTasks sessionKey={chat.sessionKey.current} />}
          <div className="messages" ref={listRef} aria-live="polite">
            {demoSteps && (
              <DemoDraft
                steps={demoSteps}
                onRun={(prompt, startUrl) => {
                  setDemoSteps(null);
                  chat.send(prompt, { mode: 'browse', ...(startUrl ? { startUrl } : {}) });
                }}
                onClose={() => {
                  setDemoSteps(null);
                }}
              />
            )}
            {!configured && (
              <div className="empty">
                <h1>
                  <img className="logo" src="/logo.png" alt="Eves" width={72} height={72} />
                </h1>
                <p className="muted">Connect a server to start chatting with your own model.</p>
                <button type="button" className="primary" onClick={openSettings}>
                  Open settings
                </button>
              </div>
            )}
            {configured && chat.turns.length === 0 && (
              <div className="empty">
                <h1>
                  <img className="logo" src="/logo.png" alt="Eves" width={72} height={72} />
                </h1>
                {browse ? (
                  <p className="muted">
                    Give <strong>{settings.server.model}</strong> a task. It works in this tab and
                    any tabs it opens, in a tab group named after the task, and{' '}
                    {settings.permissions.defaultPolicy === 'allow'
                      ? 'acts without asking on sites you have not set (Auto).'
                      : 'asks before acting on sites you have not allowed.'}
                  </p>
                ) : (
                  <>
                    <p className="muted">
                      Chatting with <strong>{settings.server.model}</strong> on your server.
                    </p>
                    <button type="button" onClick={() => void send('Summarize this page.', true)}>
                      Summarize this page
                    </button>
                  </>
                )}
              </div>
            )}
            {chat.turns.map((turn, i) => (
              <Message
                key={turn.id}
                turn={turn}
                {...(turn.role === 'user'
                  ? {
                      mode: (() => {
                        const next = chat.turns[i + 1];
                        return next && isAgentTurn(next) ? 'browse' : 'chat';
                      })(),
                    }
                  : {})}
                showThinking={settings.showThinking}
                onApprove={(approvalId, decision) => {
                  chat.approve(turn.id, approvalId, decision);
                }}
                {...(i === lastIndex ? { onRetry: chat.retry } : {})}
              />
            ))}
          </div>

          <Composer
            disabled={!configured}
            placeholder={browse ? 'What should Eves do?' : 'Ask anything'}
            streaming={chat.streaming}
            onSend={(text) => send(text)}
            onAttach={(list) => void attachments.add(list)}
            skills={skills.filter((s) => s.enabled)}
            onSkill={(skill, request) => send(request, attachPage, skill)}
            savedFiles={savedFiles}
            onReference={(file) => void attachments.reference(file)}
            hasAttachments={files.length > 0}
            attaching={attachments.reading > 0}
            shortcuts={shortcuts}
            onShortcut={(shortcut) => {
              chat.send(shortcut.prompt, {
                mode: shortcut.mode,
                shortcut: shortcut.name,
                ...(shortcut.startUrl ? { startUrl: shortcut.startUrl } : {}),
              });
              return true;
            }}
            onStop={chat.stop}
            accessory={
              <>
                {pageError && (
                  <p className="notice error small" role="alert">
                    {pageError}
                  </p>
                )}
                {attachments.errors.map((message) => (
                  <p key={message} className="notice error small" role="alert">
                    {message}
                  </p>
                ))}
                {attachments.reading > 0 && (
                  <p className="muted small" role="status">
                    Reading {attachments.reading === 1 ? 'the file' : 'the files'}…
                  </p>
                )}
                <AttachmentChips
                  files={files}
                  vision={vision}
                  contextBudget={contextBudget}
                  onRemove={attachments.remove}
                  onKeep={(file) => void attachments.keep(file)}
                />
                {blindImages.length > 0 && (
                  <p className="notice small" role="status">
                    {settings.server.model} can't see images, so{' '}
                    {blindImages.map((f) => f.name).join(', ')}{' '}
                    {blindImages.length === 1 ? 'is' : 'are'} not sent. Pick a model that accepts
                    images, or set Screenshots to On in the settings if this one does.
                  </p>
                )}
                {pendingTokens > contextBudget && (
                  <p className="notice small" role="status">
                    With these files the conversation comes to about{' '}
                    {Math.round(pendingTokens / 1000).toLocaleString()}K tokens, more than the{' '}
                    {Math.round(contextBudget / 1000).toLocaleString()}K context budget. The server
                    may drop the start of the conversation; start a new chat to keep it all.
                  </p>
                )}
                {recording && (
                  <div className="recording" role="status">
                    <span className="rec-dot" aria-hidden="true" />
                    <span>
                      {recording.tabId === -1
                        ? 'The recorded tab was closed.'
                        : `Recording your steps in “${recording.title}”.`}{' '}
                      {String(Math.max(recording.steps.length - 1, 0))} so far.
                    </span>
                    <button type="button" onClick={() => void stopRecording()}>
                      Stop recording
                    </button>
                  </div>
                )}
                {configured && browse && (
                  <div className="accessories">
                    <ApprovalSwitch settings={settings} />
                    {!recording && (
                      <button
                        type="button"
                        className="chip"
                        title="Do a task yourself while Eves watches, then save it as a shortcut"
                        onClick={() => void startRecording()}
                      >
                        <span aria-hidden="true">●</span> Record a workflow
                      </button>
                    )}
                  </div>
                )}
                {configured && !browse && (
                  <div className="accessories">
                    <button
                      type="button"
                      className={`chip${attachPage ? ' on' : ''}`}
                      aria-pressed={attachPage}
                      title={
                        attachPage
                          ? pageTitle
                          : 'Send the text of the current page with your message'
                      }
                      onClick={() => void toggleAttach()}
                    >
                      <span aria-hidden="true">▤</span>{' '}
                      {attachPage ? pageTitle || 'This page' : 'Ask about this page'}
                    </button>
                  </div>
                )}
              </>
            }
          />
        </div>
        {view === 'history' && (
          <PanelView
            title="History"
            onClose={() => {
              closeView();
            }}
          >
            <History
              currentId={chat.conversationId.current}
              onOpen={(id) => {
                closeView('composer');
                void chat.open(id);
              }}
            />
          </PanelView>
        )}
        {view === 'files' && (
          <PanelView
            title="Files"
            onClose={() => {
              closeView();
            }}
          >
            <div className="files-view">
              <SavedFiles />
            </div>
          </PanelView>
        )}
      </div>
    </div>
  );
}

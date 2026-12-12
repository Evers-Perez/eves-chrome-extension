import { useEffect, useRef, useState } from 'react';
import { browser } from 'wxt/browser';
import { listModels } from '../../providers/openai.ts';
import {
  isConfigured,
  loadSettings,
  updateSettings,
  watchSettings,
  type Settings,
} from '../../storage/settings.ts';
import { Composer } from './Composer.tsx';
import { Message } from './Message.tsx';
import { useChat } from './useChat.ts';
import './sidepanel.css';

function openSettings() {
  void browser.runtime.openOptionsPage();
}

function ModelPicker({ settings }: { settings: Settings }) {
  const [models, setModels] = useState<string[]>([]);
  const { baseUrl, apiKey, model } = settings.server;

  useEffect(() => {
    const controller = new AbortController();
    listModels({ baseUrl, apiKey }, controller.signal)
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

export function App() {
  const [settings, setSettings] = useState<Settings | null>(null);
  const chat = useChat();
  const listRef = useRef<HTMLDivElement>(null);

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

  if (!settings || !chat.loaded) return null;
  const configured = isConfigured(settings);
  const lastIndex = chat.turns.length - 1;

  return (
    <div className="panel">
      <header className="panel-header">
        {configured ? <ModelPicker settings={settings} /> : <span className="title">Eves</span>}
        <div className="header-actions">
          <button
            type="button"
            className="ghost icon"
            title="New chat"
            aria-label="New chat"
            disabled={chat.turns.length === 0}
            onClick={chat.clear}
          >
            ＋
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

      <div className="messages" ref={listRef} aria-live="polite">
        {!configured && (
          <div className="empty">
            <h1>Eves</h1>
            <p className="muted">Connect a server to start chatting with your own model.</p>
            <button type="button" className="primary" onClick={openSettings}>
              Open settings
            </button>
          </div>
        )}
        {configured && chat.turns.length === 0 && (
          <div className="empty">
            <h1>Eves</h1>
            <p className="muted">
              Chatting with <strong>{settings.server.model}</strong> on your server.
            </p>
          </div>
        )}
        {chat.turns.map((turn, i) => (
          <Message
            key={turn.id}
            turn={turn}
            showThinking={settings.showThinking}
            {...(i === lastIndex ? { onRetry: chat.retry } : {})}
          />
        ))}
      </div>

      <Composer
        disabled={!configured}
        streaming={chat.streaming}
        onSend={(text) => {
          chat.send(text);
        }}
        onStop={chat.stop}
      />
    </div>
  );
}

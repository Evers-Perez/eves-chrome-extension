import { useEffect, useId, useState } from 'react';
import { browser } from 'wxt/browser';
import { ensureServerOriginRule, syncServerOriginRule } from '../../browser/server-origin.ts';
import { openPanelOn } from '../../browser/side-panel.ts';
import { testConnection } from '../../providers/connection.ts';
import { detectServers, type FoundServer } from '../../providers/detect.ts';
import { getOllamaCapabilities } from '../../providers/ollama.ts';
import type { ModelCapabilities } from '../../providers/types.ts';
import { loadSettings, updateSettings, type Settings } from '../../storage/settings.ts';
import '../../ui/base.css';
import './welcome.css';

const REPO = 'https://github.com/Evers-Perez/eves-chrome-extension';

type Search = 'idle' | 'searching' | 'done';

function ServerStep(props: { settings: Settings; onConnected: (models: string[]) => void }) {
  const [search, setSearch] = useState<Search>('idle');
  const [found, setFound] = useState<FoundServer[]>([]);
  const [baseUrl, setBaseUrl] = useState(props.settings.server.baseUrl);
  const [apiKey, setApiKey] = useState(props.settings.server.apiKey);
  const [error, setError] = useState<string | null>(null);
  const urlId = useId();
  const keyId = useId();

  async function find() {
    setSearch('searching');
    setError(null);
    const servers = await detectServers();
    // Detection moved the Origin rule around; point it back at the saved server.
    await ensureServerOriginRule((await loadSettings()).server.baseUrl);
    setFound(servers);
    setSearch('done');
  }

  async function connect(url: string, key: string) {
    setError(null);
    await syncServerOriginRule(url);
    const result = await testConnection({ baseUrl: url, apiKey: key });
    if (!result.ok) {
      setError(result.message);
      return;
    }
    await updateSettings({ server: { baseUrl: url, apiKey: key } });
    props.onConnected(result.models);
  }

  return (
    <section aria-labelledby="step-server">
      <h2 id="step-server">1. Connect your server</h2>
      <p className="muted">
        Eves talks to an OpenAI-compatible server you run: Ollama, LM Studio, llama.cpp, vLLM or
        similar. Your chats go nowhere else.
      </p>
      <button type="button" className="primary" onClick={() => void find()}>
        {search === 'searching' ? 'Looking…' : 'Find servers'}
      </button>
      {search === 'done' && found.length === 0 && (
        <p className="muted" role="status">
          No server answered at the usual addresses on this computer. Start one, or enter its
          address below.
        </p>
      )}
      {found.length > 0 && (
        <ul className="found" aria-label="Servers found">
          {found.map((s) => (
            <li key={s.baseUrl}>
              <span>
                <strong>{s.name}</strong> at {s.baseUrl}
                <span className="muted">
                  {' '}
                  ·{' '}
                  {s.models.length === 0
                    ? 'needs a key or has no models'
                    : `${String(s.models.length)} model${s.models.length === 1 ? '' : 's'}`}
                </span>
              </span>
              <button type="button" onClick={() => void connect(s.baseUrl, apiKey)}>
                Use this
              </button>
            </li>
          ))}
        </ul>
      )}
      <details>
        <summary>Enter an address</summary>
        <div className="field">
          <label htmlFor={urlId}>Server address</label>
          <input
            id={urlId}
            value={baseUrl}
            placeholder="http://localhost:11434"
            onChange={(e) => {
              setBaseUrl(e.target.value);
            }}
          />
        </div>
        <div className="field">
          <label htmlFor={keyId}>API key (optional)</label>
          <input
            id={keyId}
            type="password"
            autoComplete="off"
            value={apiKey}
            onChange={(e) => {
              setApiKey(e.target.value);
            }}
          />
        </div>
        <button type="button" onClick={() => void connect(baseUrl.trim(), apiKey.trim())}>
          Connect
        </button>
      </details>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}

function capabilityNote(caps: ModelCapabilities | null): string {
  if (!caps) return '';
  if (!caps.tools) {
    return 'This model has no tool calling. Chat works as usual, but Browse is less reliable.';
  }
  return caps.vision
    ? 'Works in Chat and Browse, and can see screenshots.'
    : "Works in Chat and Browse, but can't see screenshots, so it reads pages as text.";
}

function ModelStep(props: { settings: Settings; models: string[] }) {
  const [model, setModel] = useState(
    props.settings.server.model !== '' ? props.settings.server.model : (props.models[0] ?? ''),
  );
  const [caps, setCaps] = useState<{ model: string; value: ModelCapabilities | null } | null>(null);
  const id = useId();
  const { baseUrl, apiKey } = props.settings.server;

  useEffect(() => {
    if (!model) return;
    void updateSettings({ server: { model } });
    let live = true;
    void getOllamaCapabilities({ baseUrl, apiKey }, model)
      .catch(() => null)
      .then((value) => {
        if (live) setCaps({ model, value });
      });
    return () => {
      live = false;
    };
  }, [model, baseUrl, apiKey]);

  return (
    <section aria-labelledby="step-model">
      <h2 id="step-model">2. Choose a model</h2>
      {props.models.length === 0 ? (
        <p className="muted">
          The server lists no models. Download one (for Ollama: <code>ollama pull</code>), then
          reload this page.
        </p>
      ) : (
        <div className="field">
          <label htmlFor={id}>Model</label>
          <select
            id={id}
            value={model}
            onChange={(e) => {
              setModel(e.target.value);
            }}
          >
            {props.models.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>
          {caps?.model === model && <p className="muted small">{capabilityNote(caps.value)}</p>}
        </div>
      )}
    </section>
  );
}

function UsageStep() {
  async function openPanel() {
    const tab = await browser.tabs.getCurrent();
    if (tab?.id !== undefined) await openPanelOn(tab.id);
  }
  return (
    <section aria-labelledby="step-use">
      <h2 id="step-use">3. Start</h2>
      <ul className="tips">
        <li>
          <strong>Chat</strong> with your model, or ask about the page you&apos;re on.
        </li>
        <li>
          <strong>Browse</strong> gives Eves a task. It opens pages, reads them, clicks and types in
          a tab group named after the task.
        </li>
        <li>
          By default, Eves <strong>asks before it clicks or types</strong> on sites you haven&apos;t
          allowed. By default, it also asks on every site when it notices a step that enters a
          password, uploads a file, or clicks a button or link that says buy, delete or send. It can
          miss some. You can change both in settings.
        </li>
        <li>Eves blocks a built-in list of banking and payment sites until you allow them.</li>
        <li>
          Chrome shows a debugging bar while Eves clicks and types, because that&apos;s how it sends
          real input. Press Cancel on the bar to stop Eves clicking and typing in that tab.
        </li>
        <li>
          Pin Eves to the toolbar (the puzzle piece icon) and click it to open the side panel.
        </li>
      </ul>
      <div className="row">
        <button type="button" className="primary" onClick={() => void openPanel()}>
          Open side panel
        </button>
        <button type="button" onClick={() => void browser.runtime.openOptionsPage()}>
          All settings
        </button>
      </div>
    </section>
  );
}

export function App() {
  const [settings, setSettings] = useState<Settings | null>(null);
  const [models, setModels] = useState<string[] | null>(null);

  useEffect(() => {
    void loadSettings().then(setSettings);
  }, []);
  if (!settings) return null;

  return (
    <main className="welcome">
      <header>
        <img src="/icon/48.png" alt="" width={40} height={40} />
        <div>
          <h1>Set up Eves</h1>
          <p className="muted">A browser agent for the models you run yourself.</p>
        </div>
      </header>
      <ServerStep
        settings={settings}
        onConnected={(list) => {
          void loadSettings().then((s) => {
            setSettings(s);
            setModels(list);
          });
        }}
      />
      {models && <ModelStep settings={settings} models={models} />}
      {models && models.length > 0 && <UsageStep />}
      <footer className="muted small">
        By default, Eves sends your messages and page content only to the server you choose. See the{' '}
        <a href={`${REPO}/blob/main/PRIVACY.md`} target="_blank" rel="noreferrer">
          privacy policy
        </a>{' '}
        and{' '}
        <a href={`${REPO}/tree/main/docs/servers`} target="_blank" rel="noreferrer">
          setup guides
        </a>{' '}
        in the project&apos;s docs.
      </footer>
    </main>
  );
}

import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { syncServerOriginRule } from '../../browser/server-origin.ts';
import { testConnection, type ConnectionResult } from '../../providers/connection.ts';
import { getOllamaCapabilities } from '../../providers/ollama.ts';
import type { ModelCapabilities } from '../../providers/types.ts';
import {
  REASONING_EFFORTS,
  applyEdits,
  loadSettings,
  saveSettings,
  type ReasoningEffort,
  type Settings,
  type ToolMode,
  type VisionMode,
} from '../../storage/settings.ts';
import { Appearance } from './Appearance.tsx';
import { Bridge } from './Bridge.tsx';
import { Shortcuts } from './Shortcuts.tsx';
import { Skills } from './Skills.tsx';
import { SavedFiles } from '../../ui/SavedFiles.tsx';
import { SitePermissions } from './SitePermissions.tsx';
import './options.css';

const EFFORT_LABELS: Record<ReasoningEffort, string> = {
  default: "Server's default",
  none: 'Off',
  low: 'Low',
  medium: 'Medium',
  high: 'High',
};

function Field(props: { label: string; hint?: ReactNode; children: (id: string) => ReactNode }) {
  const id = useId();
  return (
    <div className="field">
      <label htmlFor={id}>{props.label}</label>
      {props.children(id)}
      {props.hint && <small className="muted">{props.hint}</small>}
    </div>
  );
}

export function App() {
  const [settings, setSettings] = useState<Settings | null>(null);
  // What the form last loaded or saved, to tell its edits from changes made elsewhere.
  const base = useRef<Settings | null>(null);
  const [connection, setConnection] = useState<ConnectionResult | null>(null);
  const [testing, setTesting] = useState(false);
  const [caps, setCaps] = useState<{ key: string; value: ModelCapabilities | null } | null>(null);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    void loadSettings().then((s) => {
      base.current = s;
      setSettings(s);
      if (s.server.baseUrl) void runTest(s);
    });
    // Run once on mount; runTest reads the settings it is given.
  }, []);

  // Look up what the chosen model supports (Ollama only; null elsewhere).
  const server = settings?.server;
  const capsKey = server ? JSON.stringify([server.baseUrl, server.apiKey, server.model]) : '';
  useEffect(() => {
    if (!server?.model) return;
    const controller = new AbortController();
    const key = capsKey;
    getOllamaCapabilities(server, server.model, controller.signal)
      .then((value) => {
        setCaps({ key, value });
      })
      .catch(() => undefined);
    return () => {
      controller.abort();
    };
    // capsKey captures every field of `server` that matters.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [capsKey]);
  const capabilities = caps?.key === capsKey ? caps.value : null;

  async function runTest(s: Settings) {
    setTesting(true);
    setConnection(null);
    // The Origin rule follows the saved URL; point it at the one being tested.
    await syncServerOriginRule(s.server.baseUrl);
    const result = await testConnection(s.server);
    setConnection(result);
    setTesting(false);
    // Pick the first model when none is chosen yet.
    if (result.ok && !s.server.model && result.models[0]) {
      const first = result.models[0];
      setSettings((cur) => (cur ? { ...cur, server: { ...cur.server, model: first } } : cur));
    }
  }

  function update(patch: Partial<Settings>) {
    setSaved(false);
    setSettings((cur) => (cur ? { ...cur, ...patch } : cur));
  }

  function updateAgent(patch: Partial<Settings['agent']>) {
    setSaved(false);
    setSettings((cur) => (cur ? { ...cur, agent: { ...cur.agent, ...patch } } : cur));
  }

  function updateServer(patch: Partial<Settings['server']>) {
    setSaved(false);
    setSettings((cur) => (cur ? { ...cur, server: { ...cur.server, ...patch } } : cur));
  }

  async function save() {
    if (!settings) return;
    const latest = await loadSettings();
    const next = base.current ? applyEdits(latest, base.current, settings) : settings;
    await saveSettings(next);
    base.current = next;
    setSettings(next);
    setSaved(true);
  }

  if (!settings) return null;

  const models = connection?.ok ? connection.models : [];
  const modelInList = models.includes(settings.server.model);

  return (
    <main className="options">
      <header>
        <img src="/icon/48.png" alt="" width={32} height={32} />
        <h1>Eves settings</h1>
      </header>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <section>
          <h2>Server</h2>
          <p className="muted">
            Any server with an OpenAI-compatible API: Ollama, LM Studio, llama.cpp, vLLM.
          </p>
          <Field label="Server URL">
            {(id) => (
              <input
                id={id}
                type="url"
                required
                value={settings.server.baseUrl}
                placeholder="http://localhost:11434"
                onChange={(e) => {
                  updateServer({ baseUrl: e.target.value });
                }}
              />
            )}
          </Field>
          <Field
            label="API key"
            hint="Stored in this browser profile only and sent only to the server above."
          >
            {(id) => (
              <input
                id={id}
                type="password"
                value={settings.server.apiKey}
                placeholder="Leave empty if the server has none"
                autoComplete="off"
                onChange={(e) => {
                  updateServer({ apiKey: e.target.value });
                }}
              />
            )}
          </Field>
          <div className="row">
            <button type="button" disabled={testing} onClick={() => void runTest(settings)}>
              {testing ? 'Testing…' : 'Test connection'}
            </button>
            {connection?.ok && (
              <span className="notice ok" role="status">
                Connected: {connection.models.length} model
                {connection.models.length === 1 ? '' : 's'} in {connection.elapsedMs} ms
              </span>
            )}
          </div>
          {connection && !connection.ok && (
            <p className="notice error" role="alert">
              {connection.message}
            </p>
          )}
        </section>

        <section>
          <h2>Model</h2>
          <Field label="Model">
            {(id) =>
              models.length > 0 ? (
                <select
                  id={id}
                  value={settings.server.model}
                  onChange={(e) => {
                    updateServer({ model: e.target.value });
                  }}
                >
                  {!modelInList && (
                    <option value={settings.server.model}>
                      {settings.server.model || 'Choose a model'}
                    </option>
                  )}
                  {models.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
              ) : (
                <input
                  id={id}
                  type="text"
                  value={settings.server.model}
                  placeholder="Test the connection to list models, or type a name"
                  onChange={(e) => {
                    updateServer({ model: e.target.value });
                  }}
                />
              )
            }
          </Field>
          {capabilities && (
            <p className="capabilities" aria-label="Model capabilities">
              <span className="badge">{capabilities.vision ? 'Images' : 'Text only'}</span>
              <span className="badge">
                {capabilities.tools ? 'Tool calling' : 'No tool calling'}
              </span>
              {capabilities.thinking && <span className="badge">Thinking</span>}
            </p>
          )}
        </section>

        <section>
          <h2>Replies</h2>
          <Field
            label="Reasoning effort"
            hint="Thinking takes as long as writing the answer. Not every model accepts every level."
          >
            {(id) => (
              <select
                id={id}
                value={settings.chatReasoningEffort}
                onChange={(e) => {
                  update({ chatReasoningEffort: e.target.value as ReasoningEffort });
                }}
              >
                {REASONING_EFFORTS.map((effort) => (
                  <option key={effort} value={effort}>
                    {EFFORT_LABELS[effort]}
                  </option>
                ))}
              </select>
            )}
          </Field>
          <Field
            label="Maximum tokens per reply"
            hint="Stopping a reply does not stop the server; it keeps generating up to this cap."
          >
            {(id) => (
              <input
                id={id}
                type="number"
                min={256}
                max={65536}
                step={256}
                value={settings.maxTokens}
                onChange={(e) => {
                  update({ maxTokens: Number(e.target.value) });
                }}
              />
            )}
          </Field>
          <label className="check">
            <input
              type="checkbox"
              checked={settings.showThinking}
              onChange={(e) => {
                update({ showThinking: e.target.checked });
              }}
            />
            <span>Show the model&apos;s thinking</span>
          </label>
          <Field label="Page text sent with “Ask about this page” (characters)">
            {(id) => (
              <input
                id={id}
                type="number"
                min={2000}
                max={200000}
                step={1000}
                value={settings.pageTextBudget}
                onChange={(e) => {
                  update({ pageTextBudget: Number(e.target.value) });
                }}
              />
            )}
          </Field>
        </section>

        <section>
          <h2>Browse mode</h2>
          <p className="muted">
            In browse mode the model reads pages and navigates to do a task, one step at a time.
          </p>
          <Field
            label="Reasoning effort per step"
            hint="Each step is a separate request; low effort keeps runs fast."
          >
            {(id) => (
              <select
                id={id}
                value={settings.agent.reasoningEffort}
                onChange={(e) => {
                  updateAgent({ reasoningEffort: e.target.value as ReasoningEffort });
                }}
              >
                {REASONING_EFFORTS.map((effort) => (
                  <option key={effort} value={effort}>
                    {EFFORT_LABELS[effort]}
                  </option>
                ))}
              </select>
            )}
          </Field>
          <div className="row two">
            <Field label="Step limit">
              {(id) => (
                <input
                  id={id}
                  type="number"
                  min={1}
                  max={100}
                  value={settings.agent.maxSteps}
                  onChange={(e) => {
                    updateAgent({ maxSteps: Number(e.target.value) });
                  }}
                />
              )}
            </Field>
            <Field label="Maximum tokens per step">
              {(id) => (
                <input
                  id={id}
                  type="number"
                  min={256}
                  max={32768}
                  step={256}
                  value={settings.agent.stepMaxTokens}
                  onChange={(e) => {
                    updateAgent({ stepMaxTokens: Number(e.target.value) });
                  }}
                />
              )}
            </Field>
          </div>
          <Field
            label="Tasks at once"
            hint="Browse tasks that may run at the same time, each in its own tabs. Each makes its own model calls, and a local server may answer one at a time."
          >
            {(id) => (
              <input
                id={id}
                type="number"
                min={1}
                max={10}
                value={settings.agent.maxRuns}
                onChange={(e) => {
                  updateAgent({ maxRuns: Number(e.target.value) });
                }}
              />
            )}
          </Field>
          <Field
            label="Context budget (tokens)"
            hint="Keep this below the server's context size minus the step cap. Older page reads and screenshots are trimmed to fit."
          >
            {(id) => (
              <input
                id={id}
                type="number"
                min={4000}
                max={1000000}
                step={1000}
                value={settings.agent.contextBudget}
                onChange={(e) => {
                  updateAgent({ contextBudget: Number(e.target.value) });
                }}
              />
            )}
          </Field>
          <div className="row two">
            <Field label="Tool calling">
              {(id) => (
                <select
                  id={id}
                  value={settings.agent.toolMode}
                  onChange={(e) => {
                    updateAgent({ toolMode: e.target.value as ToolMode });
                  }}
                >
                  <option value="auto">Detect</option>
                  <option value="native">Through the API</option>
                  <option value="text">Described in the prompt</option>
                </select>
              )}
            </Field>
            <Field label="Screenshots">
              {(id) => (
                <select
                  id={id}
                  value={settings.agent.vision}
                  onChange={(e) => {
                    updateAgent({ vision: e.target.value as VisionMode });
                  }}
                >
                  <option value="auto">If the model takes images</option>
                  <option value="on">Always</option>
                  <option value="off">Never</option>
                </select>
              )}
            </Field>
          </div>
          <label className="check">
            <input
              type="checkbox"
              checked={settings.agent.allowJavaScript}
              onChange={(e) => {
                updateAgent({ allowJavaScript: e.target.checked });
              }}
            />
            <span>
              Let the model run JavaScript in pages. Scripts can do anything the page can; on sites
              set to ask, you see and approve each one.
            </span>
          </label>
        </section>

        <section>
          <h2>Permissions</h2>
          <p className="muted">
            What the model may do on each site in browse mode. A site&apos;s own setting covers its
            subdomains.
          </p>
          <SitePermissions
            value={settings.permissions}
            onChange={(patch) => {
              setSaved(false);
              setSettings((cur) =>
                cur ? { ...cur, permissions: { ...cur.permissions, ...patch } } : cur,
              );
            }}
          />
        </section>

        <footer>
          <button type="submit" className="primary">
            Save
          </button>
          {saved && (
            <span className="muted" role="status">
              Saved
            </span>
          )}
        </footer>
      </form>

      <section className="standalone" aria-labelledby="appearance-heading">
        <h2 id="appearance-heading">Appearance</h2>
        <p className="muted">
          For the side panel and this page. System follows your computer&apos;s light or dark mode.
          Saved as soon as you pick one.
        </p>
        <Appearance />
      </section>

      <section className="standalone" aria-labelledby="shortcuts-heading">
        <h2 id="shortcuts-heading">Shortcuts</h2>
        <p className="muted">
          Saved prompts. Type <code>/name</code> in the side panel to run one. Each shortcut is
          saved on its own.
        </p>
        <Shortcuts />
      </section>

      <section className="standalone" aria-labelledby="skills-heading">
        <h2 id="skills-heading">Skills</h2>
        <p className="muted">
          Instructions for tasks you do often, like how to fill in a form or the tone you write in.
          Type <code>/name</code> in the side panel to use one. Unless a skill is set to &ldquo;only
          when I type it&rdquo;, the model also sees its name and description and loads it when it
          fits. Skills are instructions only: Eves never runs scripts from them.
        </p>
        <Skills />
      </section>

      <section className="standalone" aria-labelledby="files-heading">
        <h2 id="files-heading">Saved files</h2>
        <p className="muted">
          Files kept in this browser to use again. Type <code>@</code> in a message to send one. Pin
          a file, and the model sees its name and description in every conversation and reads it
          when it is relevant. Files go only to your model server, and only when used.
        </p>
        <SavedFiles />
      </section>

      <section className="standalone" aria-labelledby="bridge-heading">
        <h2 id="bridge-heading">Bridge for other apps</h2>
        <p className="muted">
          Lets AI apps on this computer that speak MCP (desktop assistants, code editors, agent
          frameworks) use Eves&apos;s browser tools. Their actions follow the same site permissions
          and confirmations as Eves; approvals come as notifications. Off by default.
        </p>
        <Bridge />
      </section>
    </main>
  );
}

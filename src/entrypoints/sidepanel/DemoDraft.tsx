import { useId, useState } from 'react';
import { saveShortcut, ShortcutError } from '../../storage/shortcuts.ts';
import { demoToPrompt, startPageOf, type DemoStep } from '../../workflows/demo.ts';

/** Turns a recorded demonstration into a shortcut the user can edit and save. */
export function DemoDraft(props: {
  steps: DemoStep[];
  onRun: (prompt: string, startUrl: string | undefined) => void;
  onClose: () => void;
}) {
  const [name, setName] = useState('');
  const [prompt, setPrompt] = useState(() => demoToPrompt(props.steps));
  const [startUrl, setStartUrl] = useState(() => startPageOf(props.steps) ?? '');
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  const id = useId();

  async function save() {
    try {
      const shortcut = await saveShortcut({ name, prompt, mode: 'browse', startUrl });
      setSaved(shortcut.name);
      setError(null);
    } catch (err) {
      setError(err instanceof ShortcutError ? err.message : String(err));
    }
  }

  return (
    <section className="demo-draft" aria-label="Recorded workflow">
      <h2>Recorded workflow</h2>
      <p className="muted small">
        Check the steps, then save them as a shortcut to run again or on a schedule.
      </p>
      <label htmlFor={`${id}-name`}>Shortcut name</label>
      <input
        id={`${id}-name`}
        placeholder="weekly-order"
        value={name}
        onChange={(e) => {
          setName(e.target.value);
        }}
      />
      <label htmlFor={`${id}-url`}>Start page</label>
      <input
        id={`${id}-url`}
        value={startUrl}
        onChange={(e) => {
          setStartUrl(e.target.value);
        }}
      />
      <label htmlFor={`${id}-prompt`}>Steps for the model</label>
      <textarea
        id={`${id}-prompt`}
        rows={10}
        value={prompt}
        onChange={(e) => {
          setPrompt(e.target.value);
        }}
      />
      {error && (
        <p className="error small" role="alert">
          {error}
        </p>
      )}
      {saved && (
        <p className="muted small" role="status">
          Saved as /{saved}. Schedule it in the settings.
        </p>
      )}
      <div className="row">
        <button type="button" className="primary" onClick={() => void save()}>
          Save shortcut
        </button>
        <button
          type="button"
          onClick={() => {
            props.onRun(prompt, startUrl.trim() || undefined);
          }}
        >
          Run it now
        </button>
        <button type="button" className="ghost" onClick={props.onClose}>
          {saved ? 'Close' : 'Discard'}
        </button>
      </div>
    </section>
  );
}

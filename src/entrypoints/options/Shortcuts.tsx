import { useEffect, useId, useState } from 'react';
import type { PanelMode } from '../../storage/settings.ts';
import {
  deleteShortcut,
  listShortcuts,
  saveShortcut,
  ShortcutError,
  watchShortcuts,
  type Shortcut,
} from '../../storage/shortcuts.ts';

interface Draft {
  id?: string;
  createdAt?: number;
  name: string;
  prompt: string;
  mode: PanelMode;
  startUrl: string;
}

const EMPTY: Draft = { name: '', prompt: '', mode: 'browse', startUrl: '' };

function ShortcutForm(props: {
  initial: Draft;
  submitLabel: string;
  onSaved?: () => void;
  onDelete?: () => void;
}) {
  const [draft, setDraft] = useState<Draft>(props.initial);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const id = useId();
  const set = (patch: Partial<Draft>) => {
    setDraft({ ...draft, ...patch });
    setStatus(null);
  };

  async function save() {
    try {
      const saved = await saveShortcut({
        ...(draft.id ? { id: draft.id } : {}),
        ...(draft.createdAt ? { createdAt: draft.createdAt } : {}),
        name: draft.name,
        prompt: draft.prompt,
        mode: draft.mode,
        startUrl: draft.startUrl,
      });
      setError(null);
      if (draft.id) {
        setDraft({ ...draft, name: saved.name });
        setStatus('Saved');
      } else {
        setDraft(EMPTY);
      }
      props.onSaved?.();
    } catch (err) {
      setError(err instanceof ShortcutError ? err.message : String(err));
    }
  }

  return (
    <fieldset
      className="shortcut"
      aria-label={draft.id ? `Shortcut /${draft.name}` : 'New shortcut'}
    >
      <div className="row two">
        <div className="field">
          <label htmlFor={`${id}-name`}>Name</label>
          <input
            id={`${id}-name`}
            placeholder="check-prices"
            value={draft.name}
            onChange={(e) => {
              set({ name: e.target.value });
            }}
          />
        </div>
        <div className="field">
          <label htmlFor={`${id}-mode`}>Mode</label>
          <select
            id={`${id}-mode`}
            value={draft.mode}
            onChange={(e) => {
              set({ mode: e.target.value as PanelMode });
            }}
          >
            <option value="browse">Browse</option>
            <option value="chat">Chat</option>
          </select>
        </div>
      </div>
      <div className="field">
        <label htmlFor={`${id}-prompt`}>Prompt</label>
        <textarea
          id={`${id}-prompt`}
          rows={3}
          value={draft.prompt}
          onChange={(e) => {
            set({ prompt: e.target.value });
          }}
        />
      </div>
      {draft.mode === 'browse' && (
        <div className="field">
          <label htmlFor={`${id}-url`}>Start page (optional)</label>
          <input
            id={`${id}-url`}
            placeholder="https://example.com"
            value={draft.startUrl}
            onChange={(e) => {
              set({ startUrl: e.target.value });
            }}
          />
          <p className="muted small">Opens in a new tab; otherwise the task starts in your tab.</p>
        </div>
      )}
      <div className="row">
        <button type="button" onClick={() => void save()}>
          {props.submitLabel}
        </button>
        {props.onDelete && (
          <button type="button" className="ghost" onClick={props.onDelete}>
            Delete
          </button>
        )}
        {status && (
          <span className="muted" role="status">
            {status}
          </span>
        )}
      </div>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
    </fieldset>
  );
}

function toDraft(s: Shortcut): Draft {
  return {
    id: s.id,
    createdAt: s.createdAt,
    name: s.name,
    prompt: s.prompt,
    mode: s.mode,
    startUrl: s.startUrl ?? '',
  };
}

export function Shortcuts() {
  const [list, setList] = useState<Shortcut[] | null>(null);
  useEffect(() => {
    void listShortcuts().then(setList);
    return watchShortcuts(setList);
  }, []);
  if (!list) return null;

  return (
    <>
      {list.map((s) => (
        <ShortcutForm
          key={s.id}
          initial={toDraft(s)}
          submitLabel="Save"
          onDelete={() => void deleteShortcut(s.id)}
        />
      ))}
      <ShortcutForm initial={EMPTY} submitLabel="Add shortcut" />
    </>
  );
}

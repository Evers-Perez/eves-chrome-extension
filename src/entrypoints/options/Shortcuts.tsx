import { useEffect, useId, useState } from 'react';
import { browser } from 'wxt/browser';
import type { PanelMode } from '../../storage/settings.ts';
import { describeSchedule, INTERVAL_HOURS, type Schedule } from '../../workflows/schedule.ts';
import {
  RUN_SHORTCUT,
  scheduleStateItem,
  type ScheduleState,
} from '../../workflows/schedule-state.ts';
import {
  deleteShortcut,
  listShortcuts,
  saveShortcut,
  ShortcutError,
  watchShortcuts,
  type Shortcut,
} from '../../storage/shortcuts.ts';

type ScheduleKind = 'off' | Schedule['kind'];

interface Draft {
  id?: string;
  createdAt?: number;
  name: string;
  prompt: string;
  mode: PanelMode;
  startUrl: string;
  scheduleKind: ScheduleKind;
  time: string;
  days: number[];
  everyHours: number;
}

const EMPTY: Draft = {
  name: '',
  prompt: '',
  mode: 'browse',
  startUrl: '',
  scheduleKind: 'off',
  time: '08:00',
  days: [1, 2, 3, 4, 5],
  everyHours: 6,
};

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

function toSchedule(d: Draft): Schedule | undefined {
  switch (d.scheduleKind) {
    case 'off':
      return undefined;
    case 'daily':
      return { kind: 'daily', time: d.time };
    case 'weekly':
      return { kind: 'weekly', time: d.time, days: d.days };
    case 'interval':
      return { kind: 'interval', everyHours: d.everyHours };
  }
}

function lastRun(state: ScheduleState | undefined): string | null {
  if (state?.running) return 'Running now…';
  if (!state?.lastRunAt) return null;
  const when = new Date(state.lastRunAt).toLocaleString(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
  const how =
    state.lastStatus === 'done'
      ? 'finished'
      : state.lastStatus === 'error'
        ? 'failed'
        : state.lastStatus === 'stopped'
          ? 'stopped'
          : 'started';
  return `Last run ${when}, ${how}.`;
}

function ShortcutForm(props: {
  initial: Draft;
  submitLabel: string;
  state?: ScheduleState;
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
        ...(toSchedule(draft) ? { schedule: toSchedule(draft) } : {}),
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
      <div className="field">
        <label htmlFor={`${id}-schedule`}>Run on its own</label>
        <select
          id={`${id}-schedule`}
          value={draft.scheduleKind}
          onChange={(e) => {
            set({ scheduleKind: e.target.value as ScheduleKind });
          }}
        >
          <option value="off">Only when I run it</option>
          <option value="daily">Every day</option>
          <option value="weekly">On certain days</option>
          <option value="interval">Every few hours</option>
        </select>
      </div>
      {(draft.scheduleKind === 'daily' || draft.scheduleKind === 'weekly') && (
        <div className="field">
          <label htmlFor={`${id}-time`}>At</label>
          <input
            id={`${id}-time`}
            type="time"
            value={draft.time}
            onChange={(e) => {
              set({ time: e.target.value });
            }}
          />
        </div>
      )}
      {draft.scheduleKind === 'weekly' && (
        <div className="days" role="group" aria-label="Days">
          {DAYS.map((day, i) => (
            <label key={day} className="check">
              <input
                type="checkbox"
                checked={draft.days.includes(i)}
                onChange={(e) => {
                  set({
                    days: e.target.checked
                      ? [...draft.days, i].sort((a, b) => a - b)
                      : draft.days.filter((d) => d !== i),
                  });
                }}
              />
              <span>{day}</span>
            </label>
          ))}
        </div>
      )}
      {draft.scheduleKind === 'interval' && (
        <div className="field">
          <label htmlFor={`${id}-every`}>Every</label>
          <select
            id={`${id}-every`}
            value={draft.everyHours}
            onChange={(e) => {
              set({ everyHours: Number(e.target.value) });
            }}
          >
            {INTERVAL_HOURS.map((h) => (
              <option key={h} value={h}>
                {h === 1 ? '1 hour' : `${String(h)} hours`}
              </option>
            ))}
          </select>
        </div>
      )}
      {draft.scheduleKind !== 'off' && (
        <p className="muted small">
          Runs in a background tab while the browser is open; runs missed while it was closed happen
          when it starts. Actions that need approval ask with a notification and are denied after 10
          minutes without an answer.
        </p>
      )}
      {draft.id && props.initial.scheduleKind !== 'off' && (
        <p className="muted small">
          {describeSchedule(toSchedule(props.initial) ?? { kind: 'daily', time: '' })}.{' '}
          {lastRun(props.state) ?? 'Not run yet.'}
        </p>
      )}
      <div className="row">
        <button type="button" onClick={() => void save()}>
          {props.submitLabel}
        </button>
        {draft.id && (
          <button
            type="button"
            className="ghost"
            title="Run it now in a background tab, as on a schedule"
            onClick={() => {
              void browser.runtime.sendMessage({ type: RUN_SHORTCUT, id: draft.id });
              setStatus('Started; you will get a notification when it is done.');
            }}
          >
            Run now
          </button>
        )}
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
  const schedule = s.schedule;
  return {
    ...EMPTY,
    id: s.id,
    createdAt: s.createdAt,
    name: s.name,
    prompt: s.prompt,
    mode: s.mode,
    startUrl: s.startUrl ?? '',
    scheduleKind: schedule?.kind ?? 'off',
    ...(schedule && schedule.kind !== 'interval' ? { time: schedule.time } : {}),
    ...(schedule?.kind === 'weekly' ? { days: schedule.days } : {}),
    ...(schedule?.kind === 'interval' ? { everyHours: schedule.everyHours } : {}),
  };
}

export function Shortcuts() {
  const [list, setList] = useState<Shortcut[] | null>(null);
  const [states, setStates] = useState<Record<string, ScheduleState>>({});
  useEffect(() => {
    void listShortcuts().then(setList);
    void scheduleStateItem.getValue().then(setStates);
    const stopStates = scheduleStateItem.watch((next) => {
      setStates(next);
    });
    const stopList = watchShortcuts(setList);
    return () => {
      stopStates();
      stopList();
    };
  }, []);
  if (!list) return null;

  return (
    <>
      {list.map((s) => (
        <ShortcutForm
          key={s.id}
          initial={toDraft(s)}
          {...(states[s.id] ? { state: states[s.id] } : {})}
          submitLabel="Save"
          onDelete={() => void deleteShortcut(s.id)}
        />
      ))}
      <ShortcutForm initial={EMPTY} submitLabel="Add shortcut" />
    </>
  );
}

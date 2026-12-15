import { useId, useRef, useState, type KeyboardEvent } from 'react';
import { formatSize } from '../../files/attachments.ts';
import { matchFiles, type SavedFile } from '../../storage/files.ts';
import { matchShortcuts, type Shortcut } from '../../storage/shortcuts.ts';
import type { Skill } from '../../storage/skills.ts';

type Suggestion =
  | { kind: 'shortcut'; id: string; name: string; item: Shortcut }
  | { kind: 'skill'; id: string; name: string; item: Skill }
  | { kind: 'file'; id: string; name: string; item: SavedFile };

/** Shortcuts and skills whose names match what follows "/", best first. */
function suggest(shortcuts: Shortcut[], skills: Skill[], query: string): Suggestion[] {
  const all: Suggestion[] = [
    ...shortcuts.map((s) => ({ kind: 'shortcut' as const, id: s.id, name: s.name, item: s })),
    ...skills.map((s) => ({ kind: 'skill' as const, id: s.id, name: s.name, item: s })),
  ].sort((a, b) => a.name.localeCompare(b.name));
  return matchShortcuts(all, query);
}

export function Composer(props: {
  disabled: boolean;
  streaming: boolean;
  placeholder?: string;
  /** Returns false to keep the text, e.g. when the message could not be sent. */
  onSend: (text: string) => boolean | Promise<boolean>;
  onStop: () => void;
  /** Saved shortcuts, offered when the message starts with "/". */
  shortcuts?: Shortcut[];
  onShortcut?: (shortcut: Shortcut) => boolean | Promise<boolean>;
  /** Enabled skills, offered in the same "/" menu. */
  skills?: Skill[];
  /** Sends a message that starts with "/skill-name"; `request` is the rest. */
  onSkill?: (skill: Skill, request: string) => boolean | Promise<boolean>;
  /** Extra controls shown above the text box. */
  accessory?: React.ReactNode;
  /** Called with files from the paperclip button or pasted into the box. */
  onAttach?: (files: File[]) => void;
  /** Files are waiting, so the message can be sent without text. */
  hasAttachments?: boolean;
  /** Files are still being read: hold the message until they are ready. */
  attaching?: boolean;
  /** Saved files, offered after "@". */
  savedFiles?: SavedFile[];
  /** Adds a saved file to the message. */
  onReference?: (file: SavedFile) => void;
}) {
  const [text, setText] = useState('');
  const [active, setActive] = useState(0);
  const listId = useId();
  const fileInput = useRef<HTMLInputElement>(null);
  const ready = !props.disabled && !props.streaming && props.attaching !== true;
  const canSend = ready && (text.trim() !== '' || props.hasAttachments === true);

  // "/na" suggests shortcuts and skills whose names match "na"; "@na" at the
  // end of the message suggests saved files.
  const query = /^\/(\S*)$/.exec(text)?.[1];
  const at = query === undefined ? /(^|\s)@([^\s@]*)$/.exec(text) : null;
  const suggestions: Suggestion[] = props.streaming
    ? []
    : query !== undefined
      ? suggest(props.shortcuts ?? [], props.skills ?? [], query).slice(0, 8)
      : at && props.onReference
        ? matchFiles(props.savedFiles ?? [], at[2] ?? '')
            .slice(0, 8)
            .map((f) => ({ kind: 'file' as const, id: f.id, name: f.name, item: f }))
        : [];
  const highlighted = suggestions[Math.min(active, suggestions.length - 1)];
  /** The message without the "@query" being typed. */
  const withoutAt = at ? text.slice(0, at.index + (at[1] ?? '').length) : text;

  async function choose(choice: Suggestion) {
    if (choice.kind === 'file') {
      props.onReference?.(choice.item);
      setText(withoutAt);
      setActive(0);
      return;
    }
    if (choice.kind === 'skill') {
      // Leave room to type the request after the skill's name.
      setText(`/${choice.name} `);
      setActive(0);
      return;
    }
    if (props.onShortcut && (await props.onShortcut(choice.item))) {
      setText('');
      setActive(0);
    }
  }

  /** "/skill-name rest of the message", when the name is an enabled skill. */
  function typedSkill(): { skill: Skill; request: string } | null {
    const match = /^\/([a-z0-9-]+)(?:\s+([\s\S]*))?$/.exec(text.trim());
    const skill = match && props.skills?.find((s) => s.name === match[1]);
    return skill ? { skill, request: (match[2] ?? '').trim() } : null;
  }

  async function submit() {
    if (highlighted) {
      await choose(highlighted);
      return;
    }
    if (!ready) return;
    const skill = typedSkill();
    if (skill && props.onSkill) {
      if (await props.onSkill(skill.skill, skill.request)) setText('');
      return;
    }
    if (!canSend) return;
    if (await props.onSend(text.trim())) setText('');
  }

  function onKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (suggestions.length > 0 && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
      e.preventDefault();
      const step = e.key === 'ArrowDown' ? 1 : -1;
      setActive(
        (Math.min(active, suggestions.length - 1) + step + suggestions.length) % suggestions.length,
      );
      return;
    }
    if (suggestions.length > 0 && e.key === 'Escape') {
      e.preventDefault();
      // Drop what opened the menu: the whole "/name", or just the "@name".
      setText(at ? withoutAt : '');
      return;
    }
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      void submit();
    }
  }

  return (
    <form
      className="composer"
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
    >
      {props.accessory}
      {suggestions.length > 0 && (
        <ul
          className="shortcut-menu"
          role="listbox"
          id={listId}
          aria-label={at ? 'Saved files' : 'Shortcuts and skills'}
        >
          {suggestions.map((s) => (
            <li
              key={s.id}
              role="option"
              aria-selected={s === highlighted}
              onMouseDown={(e) => {
                // Keep focus in the text box.
                e.preventDefault();
              }}
              onClick={() => void choose(s)}
            >
              <span className="shortcut-name">
                {s.kind === 'file' ? '@' : '/'}
                {s.name}{' '}
                <span className="menu-kind">
                  {s.kind === 'skill'
                    ? 'Skill'
                    : s.kind === 'shortcut'
                      ? 'Shortcut'
                      : s.item.pinned
                        ? 'Pinned file'
                        : 'File'}
                </span>
              </span>
              <span className="muted small shortcut-prompt">
                {s.kind === 'skill'
                  ? s.item.description
                  : s.kind === 'file'
                    ? `${formatSize(s.item.size)} · ${s.item.description}`
                    : `${s.item.mode === 'browse' ? 'Browse · ' : ''}${s.item.prompt}`}
              </span>
            </li>
          ))}
        </ul>
      )}
      <div className="composer-box">
        {props.onAttach && (
          <>
            <button
              type="button"
              className="ghost attach"
              aria-label="Attach files"
              title="Attach files (or drop or paste them here)"
              disabled={props.disabled}
              onClick={() => fileInput.current?.click()}
            >
              <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
                <path
                  d="M21 11.5l-8.6 8.6a5.5 5.5 0 01-7.8-7.8l8.6-8.6a3.7 3.7 0 015.2 5.2l-8.6 8.6a1.8 1.8 0 01-2.6-2.6l7.9-7.9"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </button>
            <input
              ref={fileInput}
              type="file"
              multiple
              hidden
              aria-label="Files to attach"
              onChange={(e) => {
                const files = [...(e.target.files ?? [])];
                e.target.value = '';
                props.onAttach?.(files);
              }}
            />
          </>
        )}
        <textarea
          aria-label="Message"
          placeholder={
            props.disabled ? 'Connect a server to start' : (props.placeholder ?? 'Ask anything')
          }
          value={text}
          disabled={props.disabled}
          rows={1}
          role={suggestions.length > 0 ? 'combobox' : undefined}
          aria-expanded={suggestions.length > 0 ? true : undefined}
          aria-controls={suggestions.length > 0 ? listId : undefined}
          onChange={(e) => {
            setText(e.target.value);
            setActive(0);
          }}
          onKeyDown={onKeyDown}
          onPaste={(e) => {
            const files = [...e.clipboardData.files];
            if (files.length === 0 || !props.onAttach) return;
            e.preventDefault();
            props.onAttach(files);
          }}
        />
        {props.streaming ? (
          <button type="button" className="send" onClick={props.onStop} aria-label="Stop">
            ■
          </button>
        ) : (
          <button
            type="submit"
            className="send primary"
            disabled={!canSend && !highlighted}
            aria-label="Send"
          >
            ↑
          </button>
        )}
      </div>
    </form>
  );
}

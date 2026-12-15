import { useId, useRef, useState, type KeyboardEvent } from 'react';
import { matchShortcuts, type Shortcut } from '../../storage/shortcuts.ts';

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
  /** Extra controls shown above the text box. */
  accessory?: React.ReactNode;
  /** Called with files from the paperclip button or pasted into the box. */
  onAttach?: (files: File[]) => void;
  /** Files are waiting, so the message can be sent without text. */
  hasAttachments?: boolean;
}) {
  const [text, setText] = useState('');
  const [active, setActive] = useState(0);
  const listId = useId();
  const fileInput = useRef<HTMLInputElement>(null);
  const canSend =
    !props.disabled && !props.streaming && (text.trim() !== '' || props.hasAttachments === true);

  // "/na" suggests shortcuts whose names match "na".
  const query = /^\/(\S*)$/.exec(text)?.[1];
  const suggestions =
    query !== undefined && props.shortcuts && !props.streaming
      ? matchShortcuts(props.shortcuts, query).slice(0, 8)
      : [];
  const highlighted = suggestions[Math.min(active, suggestions.length - 1)];

  async function run(shortcut: Shortcut) {
    if (props.onShortcut && (await props.onShortcut(shortcut))) {
      setText('');
      setActive(0);
    }
  }

  async function submit() {
    if (highlighted) {
      await run(highlighted);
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
      setText('');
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
        <ul className="shortcut-menu" role="listbox" id={listId} aria-label="Shortcuts">
          {suggestions.map((s) => (
            <li
              key={s.id}
              role="option"
              aria-selected={s === highlighted}
              onMouseDown={(e) => {
                // Keep focus in the text box.
                e.preventDefault();
              }}
              onClick={() => void run(s)}
            >
              <span className="shortcut-name">/{s.name}</span>
              <span className="muted small shortcut-prompt">
                {s.mode === 'browse' ? 'Browse · ' : ''}
                {s.prompt}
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

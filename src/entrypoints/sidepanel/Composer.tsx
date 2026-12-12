import { useState, type KeyboardEvent } from 'react';

export function Composer(props: {
  disabled: boolean;
  streaming: boolean;
  onSend: (text: string) => void;
  onStop: () => void;
  /** Extra controls shown above the text box. */
  accessory?: React.ReactNode;
}) {
  const [text, setText] = useState('');
  const canSend = !props.disabled && !props.streaming && text.trim() !== '';

  function submit() {
    if (!canSend) return;
    props.onSend(text.trim());
    setText('');
  }

  function onKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      submit();
    }
  }

  return (
    <form
      className="composer"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      {props.accessory}
      <div className="composer-box">
        <textarea
          aria-label="Message"
          placeholder={props.disabled ? 'Connect a server to start' : 'Ask anything'}
          value={text}
          disabled={props.disabled}
          rows={1}
          onChange={(e) => {
            setText(e.target.value);
          }}
          onKeyDown={onKeyDown}
        />
        {props.streaming ? (
          <button type="button" className="send" onClick={props.onStop} aria-label="Stop">
            ■
          </button>
        ) : (
          <button type="submit" className="send primary" disabled={!canSend} aria-label="Send">
            ↑
          </button>
        )}
      </div>
    </form>
  );
}

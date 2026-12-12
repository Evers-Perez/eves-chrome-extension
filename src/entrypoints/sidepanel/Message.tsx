import { useState } from 'react';
import type { AssistantTurn, Turn } from '../../agent/conversation.ts';
import { Markdown } from './Markdown.tsx';

function Thinking({ turn }: { turn: AssistantTurn }) {
  // Open while the model is only thinking; closed once the answer starts,
  // unless the user has toggled it.
  const [manual, setManual] = useState<boolean | null>(null);
  const thinkingNow = turn.status === 'streaming' && !turn.content;
  const open = manual ?? thinkingNow;
  const seconds =
    turn.thinkingMs !== undefined ? Math.max(1, Math.round(turn.thinkingMs / 1000)) : null;
  const label = thinkingNow
    ? 'Thinking…'
    : seconds !== null
      ? `Thought for ${seconds} s`
      : 'Thoughts';

  return (
    <div className={`thinking${open ? ' open' : ''}`}>
      <button
        type="button"
        className="ghost thinking-toggle"
        aria-expanded={open}
        onClick={() => {
          setManual(!open);
        }}
      >
        <span className={thinkingNow ? 'pulse' : undefined}>{label}</span>
        <span aria-hidden="true">{open ? '▾' : '▸'}</span>
      </button>
      {open && <div className="thinking-text">{turn.reasoning}</div>}
    </div>
  );
}

export function Message(props: { turn: Turn; showThinking: boolean; onRetry?: () => void }) {
  const { turn } = props;

  if (turn.role === 'user') {
    return (
      <div className="message user">
        {turn.page && (
          <div className="page-chip" title={turn.page.url}>
            <span aria-hidden="true">▤</span> {turn.page.title || turn.page.url}
          </div>
        )}
        <div className="bubble">{turn.text}</div>
      </div>
    );
  }

  const waiting = turn.status === 'streaming' && !turn.content && !turn.reasoning;
  return (
    <div className="message assistant" aria-busy={turn.status === 'streaming'}>
      {props.showThinking && turn.reasoning && <Thinking turn={turn} />}
      {waiting && <div className="typing" aria-label="Waiting for the model" />}
      {turn.content && <Markdown text={turn.content} />}
      {turn.status === 'stopped' && <p className="muted small">Stopped.</p>}
      {turn.finishReason === 'length' && (
        <p className="muted small">
          Cut off at the token limit. Raise it in the settings for longer replies.
        </p>
      )}
      {turn.status === 'error' && (
        <div className="notice error" role="alert">
          <p>{turn.error}</p>
          {props.onRetry && (
            <button type="button" onClick={props.onRetry}>
              Try again
            </button>
          )}
        </div>
      )}
    </div>
  );
}

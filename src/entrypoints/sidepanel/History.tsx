import { useEffect, useState } from 'react';
import {
  clearHistory,
  deleteConversation,
  listHistory,
  watchHistory,
  type ConversationSummary,
} from '../../storage/history.ts';

function when(time: number, now = Date.now()): string {
  const date = new Date(time);
  const today = new Date(now);
  if (date.toDateString() === today.toDateString()) {
    return date.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
  }
  return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

export function History(props: { currentId: string; onOpen: (id: string) => void }) {
  const [list, setList] = useState<ConversationSummary[] | null>(null);

  useEffect(() => {
    void listHistory().then(setList);
    return watchHistory(setList);
  }, []);

  if (!list) return null;
  if (list.length === 0) {
    return (
      <div className="empty">
        <p className="muted">No saved conversations yet.</p>
      </div>
    );
  }
  return (
    <div className="history">
      <ul aria-label="Conversations">
        {list.map((c) => (
          <li key={c.id} className={c.id === props.currentId ? 'current' : undefined}>
            <button
              type="button"
              className="ghost history-open"
              onClick={() => {
                props.onOpen(c.id);
              }}
            >
              <span className="history-title">{c.title}</span>
              <span className="muted small">
                {when(c.updatedAt)}
                {c.source === 'schedule' ? ' · scheduled' : ''}
              </span>
            </button>
            <button
              type="button"
              className="ghost icon"
              aria-label={`Delete “${c.title}”`}
              title="Delete"
              onClick={() => void deleteConversation(c.id)}
            >
              ✕
            </button>
          </li>
        ))}
      </ul>
      <button type="button" className="ghost small" onClick={() => void clearHistory()}>
        Clear history
      </button>
    </div>
  );
}

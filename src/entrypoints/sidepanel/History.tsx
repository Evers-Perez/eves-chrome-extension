import { useEffect, useId, useState } from 'react';
import {
  clearHistory,
  deleteConversation,
  listHistory,
  watchHistory,
  type HistoryEntry,
} from '../../storage/history.ts';
import { CloseIcon } from '../../ui/icons.tsx';
import { groupConversations } from './history-groups.ts';

/** The search box appears once the list is longer than this. */
const SEARCH_AFTER = 6;

function when(time: number, now = Date.now()): string {
  const date = new Date(time);
  const today = new Date(now);
  if (date.toDateString() === today.toDateString()) {
    return date.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
  }
  return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

/** What a chat goes by: its title, or its first message when it has none. */
function nameOf(c: HistoryEntry): string {
  return c.shortTitle ?? c.title;
}

export function History(props: { currentId: string; onOpen: (id: string) => void }) {
  const [list, setList] = useState<HistoryEntry[] | null>(null);
  const [query, setQuery] = useState('');
  const groupId = useId();

  useEffect(() => {
    void listHistory().then(setList);
    return watchHistory(setList);
  }, []);

  if (!list) return null;
  if (list.length === 0) {
    return (
      <div className="empty">
        <p className="muted">No saved chats yet.</p>
      </div>
    );
  }

  const needle = query.trim().toLowerCase();
  // The first message too: the title may not have a word the person remembers.
  const shown = needle
    ? list.filter((c) => [nameOf(c), c.title].some((t) => t.toLowerCase().includes(needle)))
    : list;

  return (
    <div className="history">
      {list.length > SEARCH_AFTER && (
        <input
          type="search"
          className="history-search"
          aria-label="Search chats"
          placeholder="Search chats"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
          }}
          onKeyDown={(e) => {
            // Escape clears the search first, then closes the view.
            if (e.key === 'Escape' && query) {
              e.preventDefault();
              setQuery('');
            }
          }}
        />
      )}
      {shown.length === 0 && <p className="muted small">No chats match “{query}”.</p>}
      {groupConversations(shown).map(({ group, items }) => (
        <div key={group} className="history-group">
          <h3 id={`${groupId}-${group}`}>{group}</h3>
          <ul aria-labelledby={`${groupId}-${group}`}>
            {items.map((c) => {
              const current = c.id === props.currentId;
              return (
                <li key={c.id} className={current ? 'current' : undefined}>
                  <button
                    type="button"
                    className="ghost history-open"
                    aria-current={current ? 'true' : undefined}
                    onClick={() => {
                      props.onOpen(c.id);
                    }}
                  >
                    <span className="history-title">{nameOf(c)}</span>
                    <span className="muted small">
                      {current && <span className="history-badge">Current</span>}
                      {when(c.updatedAt)}
                      {c.source === 'schedule' ? ' · scheduled' : ''}
                    </span>
                  </button>
                  <button
                    type="button"
                    className="ghost icon"
                    aria-label={`Delete “${nameOf(c)}”`}
                    title="Delete"
                    onClick={() => void deleteConversation(c.id)}
                  >
                    <CloseIcon size={18} />
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
      <button
        type="button"
        className="ghost small history-clear"
        onClick={() => void clearHistory()}
      >
        Clear history
      </button>
    </div>
  );
}

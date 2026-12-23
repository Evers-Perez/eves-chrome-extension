// The scrolling list of messages. It follows the conversation as it grows,
// unless the user has scrolled up.
import { useEffect, useLayoutEffect, useRef, type ReactNode } from 'react';
import { isStreaming, type Turn } from '../../agent/conversation.ts';

/** How far from the end, in pixels, still counts as at the end. Less than a notch of the wheel. */
const NEAR_END = 48;

/**
 * `turns`: what the list follows. `draft`: a form shown above the messages,
 * which is read from its start; null when there is none. `children`: the
 * messages, or what stands in for them.
 */
export function MessageList({
  turns,
  draft,
  children,
}: {
  turns: Turn[];
  draft: ReactNode;
  children: ReactNode;
}) {
  const listRef = useRef<HTMLDivElement>(null);
  // Whether the user was at the end before the latest change. Measured when
  // they scroll, not when something is added: a tall prompt would then make
  // it look as if they had scrolled up.
  const atEnd = useRef(true);
  const conversation = useRef<string | undefined>(undefined);
  const shownTurns = useRef<Turn[] | null>(null);
  // `atEnd` from before the draft opened; null when there is no draft.
  const atEndBeforeDraft = useRef<boolean | null>(null);
  const hasDraft = draft !== null;

  function measure() {
    const el = listRef.current;
    if (el) atEnd.current = el.scrollHeight - el.scrollTop - el.clientHeight < NEAR_END;
  }

  // A layout effect, so no scroll event can be measured between the change and the scroll.
  useLayoutEffect(() => {
    const el = listRef.current;
    if (!el) return;
    const turnsChanged = turns !== shownTurns.current;
    shownTurns.current = turns;

    if (hasDraft && atEndBeforeDraft.current === null) {
      // The draft moves the end away without a scroll.
      atEndBeforeDraft.current = atEnd.current;
      measure();
    } else if (!hasDraft && atEndBeforeDraft.current !== null) {
      // Running the draft closes it and adds its task in one change, so a
      // measurement would count the task as something they scrolled up from.
      if (turnsChanged) atEnd.current = atEndBeforeDraft.current;
      else measure();
      atEndBeforeDraft.current = null;
    }
    if (!turnsChanged) return;

    const first = turns[0]?.id;
    if (first !== conversation.current) {
      conversation.current = first;
      // A task that is still running opens at its end, where a prompt may wait.
      if (isStreaming(turns)) atEnd.current = true;
      else measure();
    }
    if (atEnd.current) el.scrollTop = el.scrollHeight;
  }, [turns, hasDraft]);

  // The list gets shorter without a scroll when something opens above or
  // below it, such as the list of other tasks.
  useEffect(() => {
    const el = listRef.current;
    if (!el) return;
    const observer = new ResizeObserver(() => {
      if (atEnd.current) el.scrollTop = el.scrollHeight;
    });
    observer.observe(el);
    return () => {
      observer.disconnect();
    };
  }, []);

  return (
    <div
      className="messages"
      ref={listRef}
      aria-live="polite"
      onScroll={measure}
      onClick={() => {
        // Opening the details of a step moves the end away without a scroll.
        requestAnimationFrame(measure);
      }}
    >
      {draft}
      {children}
    </div>
  );
}

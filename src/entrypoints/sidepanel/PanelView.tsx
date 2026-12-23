import { useEffect, useId, useRef, type ReactNode } from 'react';
import { ArrowLeftIcon } from '../../ui/icons.tsx';

/**
 * A view that slides over the chat, such as History: its own surface, a title
 * bar with a way back, and Escape to close. Focus moves into the view when it
 * opens; the caller decides where it goes when it closes.
 */
export function PanelView(props: {
  title: string;
  onClose: () => void;
  /** Extra controls on the right of the title bar. */
  actions?: ReactNode;
  children: ReactNode;
}) {
  const titleId = useId();
  const ref = useRef<HTMLElement>(null);

  useEffect(() => {
    ref.current?.focus();
  }, []);

  return (
    <section
      ref={ref}
      className="panel-view"
      aria-labelledby={titleId}
      tabIndex={-1}
      onKeyDown={(e) => {
        if (e.key === 'Escape' && !e.defaultPrevented) {
          e.preventDefault();
          props.onClose();
        }
      }}
    >
      <div className="panel-view-bar">
        <button
          type="button"
          className="ghost icon"
          aria-label="Back to chat"
          title="Back to chat (Esc)"
          onClick={() => {
            props.onClose();
          }}
        >
          <ArrowLeftIcon size={18} />
        </button>
        <h2 id={titleId}>{props.title}</h2>
        {props.actions && <div className="panel-view-actions">{props.actions}</div>}
      </div>
      <div className="panel-view-body">{props.children}</div>
    </section>
  );
}

import { useId, useState } from 'react';
import type { AgentStep, AssistantTurn, Turn } from '../../agent/conversation.ts';
import { stepTitle } from '../../agent/step-titles.ts';
import type { ApprovalDecision, ApprovalRequest } from '../../permissions/gate.ts';
import type { PanelMode } from '../../storage/settings.ts';
import { saveErrorText, saveShortcut } from '../../storage/shortcuts.ts';
import {
  CheckIcon,
  ChevronDownIcon,
  ChevronRightIcon,
  CloseIcon,
  PageIcon,
  SpinnerIcon,
} from '../../ui/icons.tsx';
import { SentAttachments } from './Attachments.tsx';
import { Markdown } from './Markdown.tsx';

function Thinking({ turn }: { turn: AssistantTurn }) {
  // Open while the model is only thinking; closed once the answer starts,
  // unless the user has toggled it.
  const [manual, setManual] = useState<boolean | null>(null);
  // In agent turns the model is not thinking while a tool runs or an approval waits.
  const last = turn.steps?.at(-1);
  const busyElsewhere =
    turn.approval !== undefined || (last?.kind === 'tool' && last.status === 'running');
  const thinkingNow = turn.status === 'streaming' && !turn.content && !busyElsewhere;
  const open = manual ?? thinkingNow;
  const seconds =
    turn.thinkingMs !== undefined ? Math.max(1, Math.round(turn.thinkingMs / 1000)) : null;
  const label = thinkingNow
    ? 'Thinking…'
    : seconds !== null
      ? `Thinking · ${seconds} s`
      : 'Thinking';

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
        {open ? <ChevronDownIcon size={14} /> : <ChevronRightIcon size={14} />}
      </button>
      {open && <div className="thinking-text">{turn.reasoning}</div>}
    </div>
  );
}

const STEP_ICONS = { running: SpinnerIcon, done: CheckIcon, error: CloseIcon };
/** How a step went, for a screen reader: the icon is hidden from it. */
const STEP_STATUS = { running: 'working', stopped: 'stopped', done: 'done', error: 'failed' };

function Step({ step, streaming }: { step: AgentStep; streaming: boolean }) {
  const [open, setOpen] = useState(false);
  if (step.kind === 'note') return <p className="step-note">{step.text}</p>;
  const Icon = STEP_ICONS[step.status];
  // A step still running when its reply ended was cut off.
  const outcome = step.status === 'running' && !streaming ? 'stopped' : step.status;
  return (
    <li className={`step ${step.status}`}>
      <button
        type="button"
        className="ghost step-toggle"
        aria-expanded={open}
        onClick={() => {
          setOpen(!open);
        }}
      >
        <span className="step-icon">
          <Icon size={14} />
        </span>
        <span className="step-title">{stepTitle(step.name, step.args)}</span>
        {step.summary && <span className="step-summary">{step.summary}</span>}
        <span className="sr-only">, {STEP_STATUS[outcome]}</span>
        {step.errorShown && <span className="step-reason">{step.errorShown}</span>}
      </button>
      {open && (
        <div className="step-detail">
          <pre>{JSON.stringify(step.args, null, 2)}</pre>
          {step.error && <p className="step-error">{step.error}</p>}
        </div>
      )}
    </li>
  );
}

function Approval(props: {
  approval: ApprovalRequest;
  onAnswer: (decision: ApprovalDecision) => void;
}) {
  const { approval } = props;
  if (approval.plan) {
    return (
      <div className="approval" role="alertdialog" aria-label="Approve this plan?">
        <p className="approval-title">Approve this plan?</p>
        <ol className="plan-steps">
          {approval.plan.steps.map((step, i) => (
            <li key={i}>{step}</li>
          ))}
        </ol>
        <p className="muted small">
          {approval.plan.sites.length > 0
            ? `Eves may act on ${approval.plan.sites.join(', ')} without asking each time.${approval.plan.confirmRisky ? ' It still asks when it notices a step that enters a password, uploads a file or clicks a button that says buy, delete or send.' : ''}`
            : 'No sites to act on.'}
        </p>
        <div className="approval-buttons">
          <button
            type="button"
            className="primary"
            onClick={() => {
              props.onAnswer('task');
            }}
          >
            Approve plan
          </button>
          <button
            type="button"
            onClick={() => {
              props.onAnswer('deny');
            }}
          >
            Deny
          </button>
        </div>
      </div>
    );
  }
  return (
    <div
      className={`approval${approval.risk ? ' risky' : ''}`}
      role="alertdialog"
      aria-label="Approve this action?"
    >
      <p className="approval-title">
        Allow on <strong>{approval.site}</strong>?
      </p>
      <p className="approval-action">{approval.description}</p>
      {approval.risk && <p className="approval-risk">This {approval.risk}.</p>}
      <div className="approval-buttons">
        <button
          type="button"
          className="primary"
          onClick={() => {
            props.onAnswer('once');
          }}
        >
          Allow once
        </button>
        {!approval.risk && (
          <>
            <button
              type="button"
              onClick={() => {
                props.onAnswer('task');
              }}
            >
              Allow for this task
            </button>
            <button
              type="button"
              onClick={() => {
                props.onAnswer('always');
              }}
            >
              Always allow on this site
            </button>
          </>
        )}
        <button
          type="button"
          onClick={() => {
            props.onAnswer('deny');
          }}
        >
          Deny
        </button>
      </div>
    </div>
  );
}

function SaveAsShortcut(props: { prompt: string; mode: PanelMode }) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  const inputId = useId();

  if (saved) return <p className="muted small">Saved as /{saved}</p>;
  if (!open) {
    return (
      <button
        type="button"
        className="ghost small save-shortcut"
        onClick={() => {
          setOpen(true);
        }}
      >
        Save as shortcut
      </button>
    );
  }
  async function save() {
    try {
      const shortcut = await saveShortcut({ name, prompt: props.prompt, mode: props.mode });
      setSaved(shortcut.name);
    } catch (err) {
      setError(saveErrorText(err));
    }
  }
  return (
    <div className="shortcut-form">
      <label htmlFor={inputId} className="small">
        Shortcut name
      </label>
      <div className="row">
        <input
          id={inputId}
          autoFocus
          placeholder="standup"
          value={name}
          onChange={(e) => {
            setName(e.target.value);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') void save();
            if (e.key === 'Escape') setOpen(false);
          }}
        />
        <button type="button" className="primary" onClick={() => void save()}>
          Save
        </button>
        <button
          type="button"
          className="ghost"
          onClick={() => {
            setOpen(false);
          }}
        >
          Cancel
        </button>
      </div>
      {error && (
        <p className="error small" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

export function Message(props: {
  /** For user messages: the mode they were sent in, to save as a shortcut. */
  mode?: PanelMode;
  turn: Turn;
  showThinking: boolean;
  onRetry?: () => void;
  onApprove?: (approvalId: string, decision: ApprovalDecision) => void;
}) {
  const { turn } = props;

  if (turn.role === 'user') {
    return (
      <div className="message user">
        {turn.page && (
          <div className="page-chip" title={turn.page.url}>
            <PageIcon size={14} /> <span className="sr-only">Page: </span>
            {turn.page.title || turn.page.url}
          </div>
        )}
        {turn.shortcut && <div className="page-chip">/{turn.shortcut}</div>}
        {turn.skill && (
          <div
            className="page-chip skill-chip"
            title="The skill's instructions went with this message"
          >
            Using skill: {turn.skill.name}
          </div>
        )}
        {turn.attachments && turn.attachments.length > 0 && (
          <SentAttachments files={turn.attachments} />
        )}
        {turn.text && <div className="bubble">{turn.text}</div>}
        {!turn.shortcut && !turn.skill && !turn.attachments?.length && props.mode && (
          <SaveAsShortcut prompt={turn.text} mode={props.mode} />
        )}
      </div>
    );
  }

  const waiting = turn.status === 'streaming' && !turn.content && !turn.reasoning;
  return (
    <div className="message assistant" aria-busy={turn.status === 'streaming'}>
      {turn.used && turn.used.length > 0 && (
        <ul className="used" aria-label="Used for this reply">
          {turn.used.map((u) => (
            <li key={`${u.kind}:${u.name}`} className="page-chip">
              {u.kind === 'saved-skill'
                ? `Saved skill: /${u.name}`
                : `${u.kind === 'skill' ? 'Used skill' : 'Used saved file'}: ${u.name}`}
            </li>
          ))}
        </ul>
      )}
      {props.showThinking && turn.reasoning && <Thinking turn={turn} />}
      {turn.steps && turn.steps.length > 0 && (
        <ol className="steps" aria-label="Steps">
          {turn.steps.map((step) =>
            step.kind === 'note' ? (
              <li key={step.id} className="step">
                <Step step={step} streaming={turn.status === 'streaming'} />
              </li>
            ) : (
              <Step key={step.id} step={step} streaming={turn.status === 'streaming'} />
            ),
          )}
        </ol>
      )}
      {turn.approval && props.onApprove && (
        <Approval
          approval={turn.approval}
          onAnswer={(decision) => {
            if (turn.approval) props.onApprove?.(turn.approval.approvalId, decision);
          }}
        />
      )}
      {waiting && <div className="typing" aria-label="Waiting for the model" />}
      {turn.content && <Markdown text={turn.content} />}
      {turn.status === 'stopped' && <p className="muted small">Stopped.</p>}
      {turn.finishReason === 'max_steps' && (
        <p className="muted small">
          Reached the step limit before finishing. Raise it in the settings, or ask again to
          continue.
        </p>
      )}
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

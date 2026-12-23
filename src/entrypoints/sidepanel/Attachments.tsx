import { useCallback, useState } from 'react';
import {
  attachmentTokens,
  formatSize,
  type Attachment,
  type AttachmentKind,
} from '../../files/attachments.ts';
import { AttachmentError, readAttachment } from '../../files/read.ts';
import {
  saveFile,
  SavedFileError,
  savedFileAttachment,
  type SavedFile,
} from '../../storage/files.ts';
import { CloseIcon, ImageIcon, PageIcon } from '../../ui/icons.tsx';

/**
 * What to show when a file can't be used. An `AttachmentError` or a
 * `SavedFileError` is written for the person; anything else is wrapped.
 */
function errorText(err: unknown, problem: string): string {
  if (err instanceof AttachmentError || err instanceof SavedFileError) return err.message;
  const detail = err instanceof Error ? err.message : String(err);
  return `${problem} (${detail})`;
}

/** Files waiting to go with the next message, and errors from reading them. */
export function useAttachments() {
  const [files, setFiles] = useState<Attachment[]>([]);
  const [errors, setErrors] = useState<string[]>([]);
  const [reading, setReading] = useState(0);

  const add = useCallback(async (list: File[]) => {
    if (list.length === 0) return;
    setErrors([]);
    setReading((n) => n + list.length);
    const results = await Promise.allSettled(list.map(readAttachment));
    setReading((n) => n - list.length);
    const read = results.flatMap((r) => (r.status === 'fulfilled' ? [r.value] : []));
    const failed = results.flatMap((r) =>
      r.status === 'rejected' ? [errorText(r.reason, "Eves couldn't read the file.")] : [],
    );
    setFiles((cur) => [...cur, ...read]);
    setErrors(failed);
  }, []);

  /** Adds a saved file, unless it is already attached. */
  const reference = useCallback(async (file: SavedFile) => {
    setErrors([]);
    try {
      const attachment = await savedFileAttachment(file);
      setFiles((cur) => (cur.some((f) => f.savedId === file.id) ? cur : [...cur, attachment]));
    } catch (err) {
      setErrors([errorText(err, "Eves couldn't attach the saved file. Try again.")]);
    }
  }, []);

  /** Keeps an attached file in the saved files, so it need not be uploaded again. */
  const keep = useCallback(async (attachment: Attachment) => {
    setErrors([]);
    try {
      const saved = await saveFile(attachment);
      setFiles((cur) => cur.map((f) => (f.id === attachment.id ? { ...f, savedId: saved.id } : f)));
    } catch (err) {
      setErrors([errorText(err, "Eves couldn't save the file. Try again.")]);
    }
  }, []);

  const remove = useCallback((id: string) => {
    setFiles((cur) => cur.filter((f) => f.id !== id));
  }, []);

  const clear = useCallback(() => {
    setFiles([]);
    setErrors([]);
  }, []);

  return { files, errors, reading, add, reference, keep, remove, clear };
}

function percent(part: number, whole: number): string {
  const p = (part / whole) * 100;
  return p < 1 ? '<1%' : `${String(Math.round(p))}%`;
}

function tokens(n: number): string {
  return n < 1000 ? String(n) : `${(n / 1000).toFixed(n < 10_000 ? 1 : 0)}K`;
}

const KIND_WORD: Record<AttachmentKind, string> = { image: 'Image', pdf: 'PDF', text: 'Text' };

/** Tells a screen reader what the icon shows: the kind of file. */
function HiddenKind({ kind }: { kind: AttachmentKind }) {
  return <span className="sr-only">{KIND_WORD[kind]}: </span>;
}

/** Chips for the files about to be sent, with what each costs in context. */
export function AttachmentChips(props: {
  files: Attachment[];
  vision: boolean;
  contextBudget: number;
  onRemove: (id: string) => void;
  /** Saves the file to the user's saved files. */
  onKeep?: (file: Attachment) => void;
}) {
  if (props.files.length === 0) return null;
  return (
    <ul className="attachments" aria-label="Attached files">
      {props.files.map((f) => {
        const blind = f.kind === 'image' && !props.vision;
        const cost = attachmentTokens(f, props.vision);
        const size = formatSize(f.size);
        const warning = blind ? "Won't be sent" : f.truncated ? 'Cut to fit' : '';
        const rest = blind
          ? size
          : f.truncated
            ? `${size} · ~${tokens(cost)} tokens`
            : `${size} · ~${tokens(cost)} tokens, ${percent(cost, props.contextBudget)} of context`;
        return (
          <li key={f.id} className={`attachment${warning ? ' warn' : ''}`}>
            {f.kind === 'image' ? <ImageIcon size={14} /> : <PageIcon size={14} />}
            <HiddenKind kind={f.kind} />
            <span className="attachment-name" title={f.name}>
              {f.name}
            </span>
            {warning ? (
              <span className="attachment-meta" title={`${warning} · ${rest}`}>
                <span>{warning}</span>
                <span className="attachment-meta-rest">{` · ${rest}`}</span>
              </span>
            ) : (
              <span className="attachment-meta" title={rest}>
                {rest}
              </span>
            )}
            {props.onKeep &&
              (f.savedId ? (
                <span className="attachment-saved" title="In your saved files">
                  Saved
                </span>
              ) : (
                f.data && (
                  <button
                    type="button"
                    className="ghost attachment-keep"
                    aria-label={`Save ${f.name} to Saved files`}
                    title="Save to Saved files"
                    onClick={() => {
                      props.onKeep?.(f);
                    }}
                  >
                    Save
                  </button>
                )
              ))}
            <button
              type="button"
              className="ghost attachment-remove"
              aria-label={`Remove ${f.name}`}
              title="Remove"
              onClick={() => {
                props.onRemove(f.id);
              }}
            >
              <CloseIcon size={14} />
            </button>
          </li>
        );
      })}
    </ul>
  );
}

/** The files on a sent message. */
export function SentAttachments({ files }: { files: Attachment[] }) {
  return (
    <ul className="sent-attachments" aria-label="Attached files">
      {files.map((f) => {
        const note = f.dropped ? ' · too large to store' : f.truncated ? ' · cut to fit' : '';
        return (
          <li key={f.id} className="page-chip" title={`${f.name}, ${formatSize(f.size)}`}>
            {f.kind === 'image' ? <ImageIcon size={14} /> : <PageIcon size={14} />}{' '}
            <HiddenKind kind={f.kind} />
            <span className="sent-attachment-name">{f.name}</span>
            {note && <span className="sent-attachment-note">{note}</span>}
          </li>
        );
      })}
    </ul>
  );
}

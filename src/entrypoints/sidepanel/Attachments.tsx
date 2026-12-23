import { useCallback, useState } from 'react';
import { attachmentTokens, formatSize, type Attachment } from '../../files/attachments.ts';
import { AttachmentError, readAttachment } from '../../files/read.ts';
import {
  saveFile,
  SavedFileError,
  savedFileAttachment,
  type SavedFile,
} from '../../storage/files.ts';
import { CloseIcon, ImageIcon, PageIcon } from '../../ui/icons.tsx';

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
      r.status === 'rejected'
        ? [r.reason instanceof AttachmentError ? r.reason.message : String(r.reason)]
        : [],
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
      setErrors([err instanceof Error ? err.message : String(err)]);
    }
  }, []);

  /** Keeps an attached file in the saved files, so it need not be uploaded again. */
  const keep = useCallback(async (attachment: Attachment) => {
    setErrors([]);
    try {
      const saved = await saveFile(attachment);
      setFiles((cur) => cur.map((f) => (f.id === attachment.id ? { ...f, savedId: saved.id } : f)));
    } catch (err) {
      setErrors([err instanceof SavedFileError ? err.message : String(err)]);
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
        const details = [
          formatSize(f.size),
          blind
            ? "won't be sent"
            : `~${tokens(cost)} tokens, ${percent(cost, props.contextBudget)} of context`,
          ...(f.truncated ? ['cut to fit'] : []),
        ];
        return (
          <li key={f.id} className={`attachment${blind || f.truncated ? ' warn' : ''}`}>
            {f.kind === 'image' ? <ImageIcon size={14} /> : <PageIcon size={14} />}
            <span className="attachment-name" title={f.name}>
              {f.name}
            </span>
            <span className="attachment-meta">{details.join(' · ')}</span>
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
                    aria-label={`Save ${f.name} to my files`}
                    title="Save to my files, to use it again later"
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
        const note = f.dropped ? ' · not saved' : f.truncated ? ' · cut to fit' : '';
        return (
          <li key={f.id} className="page-chip" title={`${f.name}, ${formatSize(f.size)}`}>
            {f.kind === 'image' ? <ImageIcon size={14} /> : <PageIcon size={14} />}{' '}
            <span className="sent-attachment-name">{f.name}</span>
            {note && <span className="sent-attachment-note">{note}</span>}
          </li>
        );
      })}
    </ul>
  );
}

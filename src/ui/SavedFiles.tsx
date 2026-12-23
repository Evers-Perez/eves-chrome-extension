// The user's saved files: upload, preview, rename, pin, download and delete.
// Shown in the side panel's Saved files view and on the settings page.
import { useEffect, useId, useRef, useState } from 'react';
import { formatSize } from '../files/attachments.ts';
import { AttachmentError, readAttachment } from '../files/read.ts';
import {
  deleteFile,
  librarySize,
  listFiles,
  loadFileContent,
  MAX_LIBRARY_BYTES,
  saveFile,
  SavedFileError,
  updateFile,
  watchFiles,
  type SavedFile,
  type SavedFileContent,
} from '../storage/files.ts';
import { ImageIcon, PageIcon } from './icons.tsx';

/**
 * What to show when `problem` happened. An `AttachmentError` or a
 * `SavedFileError` is written for the person; anything else is wrapped.
 */
function errorText(err: unknown, problem: string): string {
  if (err instanceof AttachmentError || err instanceof SavedFileError) return err.message;
  const detail = err instanceof Error ? err.message : String(err);
  return `${problem} Try again. (${detail})`;
}

/** Reads files from disk and saves them; returns the messages for any that failed. */
export async function saveFilesFromDisk(files: File[]): Promise<string[]> {
  const errors: string[] = [];
  for (const file of files) {
    try {
      await saveFile(await readAttachment(file));
    } catch (err) {
      errors.push(errorText(err, "Eves couldn't add the file."));
    }
  }
  return errors;
}

function download(file: SavedFile, content: SavedFileContent) {
  const bytes = content.data
    ? Uint8Array.from(atob(content.data), (c) => c.charCodeAt(0))
    : new TextEncoder().encode(content.text ?? '');
  const url = URL.createObjectURL(new Blob([bytes], { type: file.mimeType }));
  const a = document.createElement('a');
  a.href = url;
  a.download = file.name;
  a.click();
  setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 10_000);
}

function Preview({ file }: { file: SavedFile }) {
  const [content, setContent] = useState<SavedFileContent | null>(null);
  useEffect(() => {
    void loadFileContent(file.id).then(setContent);
  }, [file.id]);
  if (!content) return null;
  if (file.kind === 'image' && content.dataUrl) {
    return <img className="file-preview-image" src={content.dataUrl} alt={file.name} />;
  }
  const text = content.text ?? '';
  return (
    <pre className="file-preview">
      {text.slice(0, 4000)}
      {text.length > 4000 ? `\n… ${(text.length - 4000).toLocaleString()} more characters` : ''}
    </pre>
  );
}

function FileRow({ file }: { file: SavedFile }) {
  const [renaming, setRenaming] = useState(false);
  const [name, setName] = useState(file.name);
  const [description, setDescription] = useState(file.description);
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const descriptionId = useId();

  async function rename() {
    try {
      await updateFile(file.id, { name });
      setRenaming(false);
      setError(null);
    } catch (err) {
      setError(errorText(err, "Eves couldn't rename the file."));
    }
  }

  const added = new Date(file.addedAt).toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
  const pinAction = file.pinned ? 'Unpin' : 'Pin';
  return (
    <li className={`saved-file${file.pinned ? ' pinned' : ''}`}>
      <div className="saved-file-main">
        <span className="saved-file-icon">
          {file.kind === 'image' ? <ImageIcon size={14} /> : <PageIcon size={14} />}
        </span>
        <div className="saved-file-info">
          {renaming ? (
            <input
              aria-label={`New name for ${file.name}`}
              value={name}
              autoFocus
              onChange={(e) => {
                setName(e.target.value);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') void rename();
                if (e.key === 'Escape') {
                  e.preventDefault();
                  setName(file.name);
                  setRenaming(false);
                }
              }}
              onBlur={() => void rename()}
            />
          ) : (
            <span className="saved-file-name">{file.name}</span>
          )}
          <span className="muted small">
            {file.kind === 'pdf' ? 'PDF' : file.kind === 'image' ? 'Image' : 'Text'} ·{' '}
            {formatSize(file.size)} · added {added}
            {file.pinned && ' · pinned'}
          </span>
        </div>
        <button
          type="button"
          className="ghost pin"
          aria-label={`${pinAction} ${file.name}`}
          title={`${pinAction} file`}
          onClick={() => void updateFile(file.id, { pinned: !file.pinned })}
        >
          {pinAction}
        </button>
      </div>
      {file.pinned && (
        <div className="saved-file-description">
          <label htmlFor={descriptionId} className="muted small">
            What the model sees about it
          </label>
          <input
            id={descriptionId}
            value={description}
            maxLength={200}
            onChange={(e) => {
              setDescription(e.target.value);
            }}
            onBlur={() => void updateFile(file.id, { description })}
            onKeyDown={(e) => {
              if (e.key === 'Enter') void updateFile(file.id, { description });
            }}
          />
        </div>
      )}
      <div className="saved-file-actions">
        <button
          type="button"
          className="ghost small"
          aria-expanded={open}
          aria-label={`Preview ${file.name}`}
          onClick={() => {
            setOpen(!open);
          }}
        >
          Preview
        </button>
        <button
          type="button"
          className="ghost small"
          aria-label={`Rename ${file.name}`}
          onClick={() => {
            setName(file.name);
            setRenaming(true);
          }}
        >
          Rename
        </button>
        <button
          type="button"
          className="ghost small"
          aria-label={`Download ${file.name}`}
          onClick={() =>
            void loadFileContent(file.id).then((c) => {
              if (c) download(file, c);
            })
          }
        >
          Download
        </button>
        <button
          type="button"
          className="ghost small"
          aria-label={`Delete ${file.name}`}
          onClick={() => void deleteFile(file.id)}
        >
          Delete
        </button>
      </div>
      {open && <Preview file={file} />}
      {error && (
        <p className="error small" role="alert">
          {error}
        </p>
      )}
    </li>
  );
}

export function SavedFiles() {
  const [list, setList] = useState<SavedFile[] | null>(null);
  const [errors, setErrors] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [dragging, setDragging] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    void listFiles().then(setList);
    return watchFiles(setList);
  }, []);
  if (!list) return null;

  async function add(files: File[]) {
    if (files.length === 0) return;
    setBusy(true);
    setErrors(await saveFilesFromDisk(files));
    setBusy(false);
  }

  const total = librarySize(list);
  return (
    <div
      className={`saved-files${dragging ? ' dropping' : ''}`}
      onDragOver={(e) => {
        if (!e.dataTransfer.types.includes('Files')) return;
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={(e) => {
        if (e.relatedTarget === null || !e.currentTarget.contains(e.relatedTarget as Node)) {
          setDragging(false);
        }
      }}
      onDrop={(e) => {
        if (!e.dataTransfer.types.includes('Files')) return;
        e.preventDefault();
        setDragging(false);
        void add([...e.dataTransfer.files]);
      }}
    >
      <div className="saved-files-bar">
        <button type="button" onClick={() => input.current?.click()} disabled={busy}>
          Add files
        </button>
        <input
          ref={input}
          type="file"
          multiple
          hidden
          aria-label="Files to add"
          onChange={(e) => {
            const files = [...(e.target.files ?? [])];
            e.target.value = '';
            void add(files);
          }}
        />
        <span className="muted small saved-files-total" aria-live="polite">
          {busy
            ? 'Saving…'
            : `${String(list.length)} ${list.length === 1 ? 'file' : 'files'}, ${formatSize(total)} of ${formatSize(MAX_LIBRARY_BYTES)}`}
        </span>
      </div>
      <p className="muted small saved-files-hint">
        Type <code>@</code> in a message to attach a file, or pin it so the model can read it when
        it&apos;s relevant.
      </p>
      {errors.map((message) => (
        <p key={message} className="notice error small" role="alert">
          {message}
        </p>
      ))}
      {list.length === 0 ? (
        <p className="muted small saved-files-empty">
          Files you save here stay in this browser. Drop files here or use Add files.
        </p>
      ) : (
        <ul className="saved-file-list" aria-label="Saved files">
          {list.map((f) => (
            <FileRow key={f.id} file={f} />
          ))}
        </ul>
      )}
    </div>
  );
}

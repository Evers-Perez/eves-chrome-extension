// Files the user keeps in the browser to use again: an index of metadata plus
// one storage item per file, like the conversation history. Nothing here is
// sent anywhere; a file goes to the model server only when it is used.
import { storage } from 'wxt/utils/storage';
import type { Attachment, AttachmentKind } from '../files/attachments.ts';

/** Largest file the library keeps. */
export const MAX_SAVED_FILE_BYTES = 10 * 1024 * 1024;
/** Total size of the library. */
export const MAX_LIBRARY_BYTES = 200 * 1024 * 1024;
export const MAX_FILE_DESCRIPTION = 200;

export interface SavedFile {
  id: string;
  name: string;
  mimeType: string;
  /** Size of the original file in bytes. */
  size: number;
  kind: AttachmentKind;
  addedAt: number;
  /** Pinned files are listed to the model in every conversation. */
  pinned: boolean;
  /** One line about the file, shown to the model when it is pinned. */
  description: string;
}

/** What the model reads (text or a downscaled image), and the original bytes. */
export interface SavedFileContent {
  text?: string;
  dataUrl?: string;
  /** Base64 of the original file, for uploads to pages and downloads. */
  data?: string;
}

const indexItem = storage.defineItem<SavedFile[]>('local:files', { fallback: [] });

function contentKey(id: string): `local:file:${string}` {
  return `local:file:${id}`;
}

export class SavedFileError extends Error {}

export async function listFiles(): Promise<SavedFile[]> {
  return indexItem.getValue();
}

export function watchFiles(callback: (list: SavedFile[]) => void): () => void {
  return indexItem.watch((list) => {
    callback(list);
  });
}

export function librarySize(list: SavedFile[]): number {
  return list.reduce((n, f) => n + f.size, 0);
}

/** A starting description: the first line of text, or what kind of file it is. */
export function defaultDescription(a: Pick<Attachment, 'kind' | 'text'>): string {
  const line = (a.text ?? '')
    .split('\n')
    .map((l) => l.replace(/^[#>*\-\s]+|\[Page \d+\]/g, '').trim())
    .find((l) => l.length > 0);
  if (line) return line.length > 100 ? `${line.slice(0, 99)}…` : line;
  return a.kind === 'image' ? 'An image' : a.kind === 'pdf' ? 'A PDF document' : 'A text file';
}

/** Saves an attachment (as read from disk) into the library. */
export async function saveFile(a: Attachment, now = Date.now()): Promise<SavedFile> {
  if (a.size > MAX_SAVED_FILE_BYTES) {
    throw new SavedFileError(`${a.name} is larger than 10 MB, the most a saved file can be.`);
  }
  if (!a.data) {
    throw new SavedFileError(`${a.name} can't be saved. Its contents aren't available.`);
  }
  const list = await indexItem.getValue();
  if (librarySize(list) + a.size > MAX_LIBRARY_BYTES) {
    throw new SavedFileError('Your saved files are at the 200 MB limit. Delete some to make room.');
  }
  const file: SavedFile = {
    id: crypto.randomUUID(),
    name: a.name,
    mimeType: a.mimeType,
    size: a.size,
    kind: a.kind,
    addedAt: now,
    pinned: false,
    description: defaultDescription(a),
  };
  const content: SavedFileContent = {
    ...(a.text !== undefined ? { text: a.text } : {}),
    ...(a.dataUrl ? { dataUrl: a.dataUrl } : {}),
    data: a.data,
  };
  await storage.setItem(contentKey(file.id), content);
  await indexItem.setValue([file, ...list]);
  return file;
}

export async function loadFileContent(id: string): Promise<SavedFileContent | null> {
  return storage.getItem<SavedFileContent>(contentKey(id));
}

/** A saved file as an attachment for the next message. */
export async function savedFileAttachment(file: SavedFile): Promise<Attachment> {
  const content = await loadFileContent(file.id);
  if (!content) throw new SavedFileError(`${file.name} is missing from your saved files.`);
  return {
    id: crypto.randomUUID(),
    name: file.name,
    mimeType: file.mimeType,
    size: file.size,
    kind: file.kind,
    savedId: file.id,
    ...(content.text !== undefined ? { text: content.text } : {}),
    ...(content.dataUrl ? { dataUrl: content.dataUrl } : {}),
    ...(content.data ? { data: content.data } : {}),
  };
}

export async function updateFile(
  id: string,
  patch: Partial<Pick<SavedFile, 'name' | 'pinned' | 'description'>>,
): Promise<void> {
  const clean = { ...patch };
  if (clean.name !== undefined) {
    clean.name = clean.name.trim();
    if (!clean.name) throw new SavedFileError('A file needs a name.');
  }
  if (clean.description !== undefined) {
    clean.description = clean.description
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, MAX_FILE_DESCRIPTION);
  }
  const list = await indexItem.getValue();
  await indexItem.setValue(list.map((f) => (f.id === id ? { ...f, ...clean } : f)));
}

export async function deleteFile(id: string): Promise<void> {
  const list = await indexItem.getValue();
  await storage.removeItem(contentKey(id));
  await indexItem.setValue(list.filter((f) => f.id !== id));
}

export function pinnedFiles(list: SavedFile[]): SavedFile[] {
  return list.filter((f) => f.pinned);
}

/** Files whose names match what follows "@" in the composer, best first. */
export function matchFiles(list: SavedFile[], query: string): SavedFile[] {
  const q = query.trim().toLowerCase();
  if (!q) return list;
  const name = (f: SavedFile) => f.name.toLowerCase();
  return [
    ...list.filter((f) => name(f).startsWith(q)),
    ...list.filter((f) => !name(f).startsWith(q) && name(f).includes(q)),
  ];
}

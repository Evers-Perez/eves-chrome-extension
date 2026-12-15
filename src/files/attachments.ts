// Files the user attaches to a message: what kind they are, how much of the
// context they take, how they are cut to fit, and how they reach the model.
// Reading a File into an Attachment happens in read.ts (it needs the DOM).
import type { ContentPart } from '../providers/types.ts';

export type AttachmentKind = 'text' | 'image' | 'pdf';

export interface Attachment {
  id: string;
  name: string;
  mimeType: string;
  /** Size of the original file in bytes. */
  size: number;
  kind: AttachmentKind;
  /** The file's text, for text files and PDFs (the whole text, before fitting). */
  text?: string;
  /** For images: a data URL, downscaled for the model. */
  dataUrl?: string;
  /** Set once the text was cut to fit the context budget. */
  truncated?: { shownChars: number; totalChars: number };
  /** The content was too large to keep in the history; only the name is left. */
  dropped?: boolean;
  /** Set when the attachment came from the user's saved files. */
  savedId?: string;
  /**
   * The original bytes as base64, so a browse task can upload the file to a
   * page. Kept in memory only, never saved.
   */
  data?: string;
}

/** Files larger than this are not read. */
export const MAX_ATTACHMENT_BYTES = 20 * 1024 * 1024;
/** Raw bytes are kept for uploads up to this size (the upload tool's limit). */
export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;
/** Text or image data above this many characters is not kept in the history. */
export const HISTORY_CAP_CHARS = 512 * 1024;
/** Images are downscaled so their longer side is at most this. */
export const IMAGE_MAX_SIDE = 1568;

/** Same rough rate as the agent's context budget. */
const CHARS_PER_TOKEN = 3.5;
/** A downscaled image costs roughly this many tokens on common VLMs. */
export const IMAGE_TOKENS = 1_200;
/** Share of the context budget the files in one message may take. */
const FILE_SHARE = 0.5;

const TEXT_EXTENSIONS = new Set([
  'txt',
  'md',
  'markdown',
  'csv',
  'tsv',
  'json',
  'jsonl',
  'xml',
  'yaml',
  'yml',
  'toml',
  'ini',
  'cfg',
  'conf',
  'env',
  'log',
  'html',
  'htm',
  'css',
  'scss',
  'svg',
  'js',
  'mjs',
  'cjs',
  'jsx',
  'ts',
  'tsx',
  'py',
  'rb',
  'go',
  'rs',
  'java',
  'kt',
  'swift',
  'c',
  'h',
  'cc',
  'cpp',
  'hpp',
  'cs',
  'php',
  'sh',
  'bash',
  'zsh',
  'ps1',
  'sql',
  'r',
  'lua',
  'pl',
  'tex',
  'rst',
  'org',
  'srt',
  'vtt',
]);

const TEXT_MIME =
  /^(text\/|application\/(json|xml|x-yaml|yaml|toml|javascript|x-sh|sql)\b)|\+(json|xml)$/;

/** Images the model can take as they are; others are re-encoded as JPEG. */
export const MODEL_IMAGE_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp', 'image/gif']);

export function extensionOf(name: string): string {
  return /\.([a-z0-9]+)$/i.exec(name)?.[1]?.toLowerCase() ?? '';
}

/** Which kind of attachment a file is, or null when it can't be read. */
export function kindOf(name: string, mimeType: string): AttachmentKind | null {
  const ext = extensionOf(name);
  if (mimeType === 'application/pdf' || ext === 'pdf') return 'pdf';
  // SVG is text the model can read, not an image it can see.
  if (mimeType === 'image/svg+xml' || ext === 'svg') return 'text';
  if (mimeType.startsWith('image/')) return 'image';
  if (TEXT_MIME.test(mimeType) || TEXT_EXTENSIONS.has(ext)) return 'text';
  return null;
}

/** Text with many NUL or control characters is a binary file in disguise. */
export function looksBinary(text: string): boolean {
  const sample = text.slice(0, 4096);
  if (sample.includes('\0')) return true;
  let odd = 0;
  for (const ch of sample) {
    const code = ch.charCodeAt(0);
    if (ch === '�' || (code < 32 && ch !== '\n' && ch !== '\r' && ch !== '\t')) odd++;
  }
  return sample.length > 0 && odd / sample.length > 0.1;
}

export function formatSize(bytes: number): string {
  if (bytes < 1024) return `${String(bytes)} B`;
  if (bytes < 1024 * 1024) return `${String(Math.round(bytes / 1024))} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

export function charsToTokens(chars: number): number {
  return Math.ceil(chars / CHARS_PER_TOKEN);
}

/** How many characters of file text one message may carry. */
export function fileBudgetChars(contextBudgetTokens: number): number {
  return Math.floor(contextBudgetTokens * FILE_SHARE * CHARS_PER_TOKEN);
}

/** Rough tokens an attachment takes as sent (after fitting). */
export function attachmentTokens(a: Attachment, vision: boolean): number {
  if (a.dropped) return 20;
  if (a.kind === 'image') return vision ? IMAGE_TOKENS : 20;
  const chars = a.truncated ? a.truncated.shownChars : (a.text?.length ?? 0);
  return charsToTokens(chars) + 20;
}

/**
 * Cuts file text to fit the budget, in order: earlier files keep their text
 * and later ones get what is left. Each attachment keeps its full text in
 * `text`; `truncated` says how much of it is sent.
 */
export function fitAttachments(list: Attachment[], budgetChars: number): Attachment[] {
  let left = budgetChars;
  return list.map((a) => {
    if (a.kind === 'image' || a.text === undefined) return a;
    const total = a.text.length;
    const { truncated: _old, ...rest } = a;
    if (total <= left) {
      left -= total;
      return rest;
    }
    const shown = Math.max(0, left);
    left = 0;
    return { ...rest, truncated: { shownChars: shown, totalChars: total } };
  });
}

function escapeAttr(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
}

/** The text the model reads for a text or PDF attachment. */
export function formatFile(a: Attachment): string {
  const attrs = `name="${escapeAttr(a.name)}" type="${escapeAttr(a.mimeType)}" size="${formatSize(a.size)}"`;
  if (a.dropped) {
    return `<file ${attrs} missing="true">\n[This file was attached earlier but was too large to keep in the saved conversation.]\n</file>`;
  }
  const text = a.text ?? '';
  if (!a.truncated) return `<file ${attrs}>\n${text}\n</file>`;
  const { shownChars, totalChars } = a.truncated;
  const note = `[Cut to fit the context budget: this is the first ${shownChars.toLocaleString('en-US')} of ${totalChars.toLocaleString('en-US')} characters.]`;
  return `<file ${attrs} truncated="true">\n${text.slice(0, shownChars)}\n${note}\n</file>`;
}

/**
 * The parts of a user message for its attachments. Images go as image parts
 * when the model can see them; otherwise the model is told one was left out.
 */
export function attachmentParts(list: Attachment[], vision: boolean): ContentPart[] {
  const parts: ContentPart[] = [];
  for (const a of list) {
    if (a.kind !== 'image') {
      parts.push({ type: 'text', text: formatFile(a) });
    } else if (a.dropped || !a.dataUrl) {
      parts.push({
        type: 'text',
        text: `[The user attached an image, ${a.name}, that is no longer available.]`,
      });
    } else if (!vision) {
      parts.push({
        type: 'text',
        text: `[The user attached an image, ${a.name}, but this model can't see images, so it was not sent.]`,
      });
    } else {
      parts.push({ type: 'text', text: `Attached image: ${a.name}` });
      parts.push({ type: 'image_url', image_url: { url: a.dataUrl } });
    }
  }
  return parts;
}

/**
 * The attachment as saved with the conversation: without the raw bytes, with
 * the text cut to what was sent, and only the name when it is too large.
 */
export function compactAttachment(a: Attachment): Attachment {
  const { data: _data, ...rest } = a;
  if (rest.dropped) return rest;
  const sentText =
    rest.text !== undefined && rest.truncated
      ? rest.text.slice(0, rest.truncated.shownChars)
      : rest.text;
  const chars = (sentText?.length ?? 0) + (rest.dataUrl?.length ?? 0);
  if (chars > HISTORY_CAP_CHARS) {
    const { text: _t, dataUrl: _d, truncated: _tr, ...meta } = rest;
    return { ...meta, dropped: true };
  }
  return sentText === undefined ? rest : { ...rest, text: sentText };
}

/** Files a browse task can upload to a page: those whose bytes are at hand. */
export interface UploadableFile {
  name: string;
  mimeType: string;
  size: number;
  base64: string;
}

export function uploadable(list: Attachment[]): UploadableFile[] {
  return list.flatMap((a) =>
    a.data ? [{ name: a.name, mimeType: a.mimeType, size: a.size, base64: a.data }] : [],
  );
}

import { browser } from 'wxt/browser';
import { screenshot } from '../browser/capture.ts';
import { putFile } from '../browser/page-actions.ts';
import { runInTab } from '../browser/scripting.ts';
import { listFiles, loadFileContent } from '../storage/files.ts';
import { authorizeCurrentTab } from './authorize.ts';
import { describeForPerson, settle } from './targets.ts';
import { defineTool, stringArg, ToolError, type ToolContext } from './types.ts';

const MAX_BYTES = 10 * 1024 * 1024;

interface FileData {
  name: string;
  mimeType: string;
  base64: string;
  size: number;
  from: string;
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(binary);
}

export function formatSize(bytes: number): string {
  if (bytes < 1024) return `${String(bytes)} B`;
  if (bytes < 1024 * 1024) return `${String(Math.round(bytes / 1024))} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

const MIME_BY_EXTENSION: Record<string, string> = {
  txt: 'text/plain',
  csv: 'text/csv',
  json: 'application/json',
  md: 'text/markdown',
  html: 'text/html',
  xml: 'application/xml',
  svg: 'image/svg+xml',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
};

export function guessMimeType(name: string): string {
  const ext = /\.([a-z0-9]+)$/i.exec(name)?.[1]?.toLowerCase() ?? '';
  return MIME_BY_EXTENSION[ext] ?? 'application/octet-stream';
}

async function loadFile(
  args: {
    name?: unknown;
    content?: unknown;
    url?: unknown;
    screenshot?: unknown;
    attachment?: unknown;
    saved_file?: unknown;
  },
  ctx: ToolContext,
): Promise<FileData> {
  const sources = [
    args.content !== undefined,
    args.url !== undefined,
    args.screenshot === true,
    args.attachment !== undefined,
    args.saved_file !== undefined,
  ];
  if (sources.filter(Boolean).length !== 1) {
    throw new ToolError(
      'Give exactly one of "content", "url", "attachment", "saved_file" or "screenshot": true.',
    );
  }
  if (args.saved_file !== undefined) {
    const wanted = stringArg(args, 'saved_file').trim();
    const files = await listFiles();
    const file =
      files.find((f) => f.name === wanted) ??
      files.find((f) => f.name.toLowerCase() === wanted.toLowerCase());
    const data = file && (await loadFileContent(file.id))?.data;
    if (!file || !data) {
      throw new ToolError(`The user has no saved file named "${wanted}".`);
    }
    const name = typeof args.name === 'string' && args.name.trim() ? args.name : file.name;
    return {
      name,
      mimeType: file.mimeType || guessMimeType(name),
      base64: data,
      size: file.size,
      from: 'your saved files',
    };
  }
  if (args.attachment !== undefined) {
    const wanted = stringArg(args, 'attachment').trim();
    const files = ctx.attachments ?? [];
    const file =
      files.find((f) => f.name === wanted) ??
      files.find((f) => f.name.toLowerCase() === wanted.toLowerCase());
    if (!file) {
      throw new ToolError(
        files.length
          ? `No attached file is named "${wanted}". Attached: ${files.map((f) => f.name).join(', ')}.`
          : 'The user has not attached any files to this task.',
      );
    }
    const name = typeof args.name === 'string' && args.name.trim() ? args.name : file.name;
    return {
      name,
      mimeType: file.mimeType || guessMimeType(name),
      base64: file.base64,
      size: file.size,
      from: 'a file you attached',
    };
  }
  if (typeof args.content === 'string') {
    const name = stringArg(args, 'name');
    const bytes = new TextEncoder().encode(args.content);
    return {
      name,
      mimeType: guessMimeType(name),
      base64: bytesToBase64(bytes),
      size: bytes.length,
      from: 'text Eves wrote',
    };
  }
  if (args.screenshot === true) {
    const shot = await screenshot(ctx.tabs.currentTabId);
    const base64 = shot.dataUrl.slice(shot.dataUrl.indexOf(',') + 1);
    const name = typeof args.name === 'string' && args.name.trim() ? args.name : 'screenshot.jpg';
    return {
      name,
      mimeType: 'image/jpeg',
      base64,
      size: Math.floor((base64.length * 3) / 4),
      from: 'a screenshot of the tab',
    };
  }
  const url = stringArg(args, 'url');
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    throw new ToolError(`"${url}" is not a full URL.`);
  }
  await ctx.authorize({ kind: 'read', tool: 'upload_file', url: parsed.href, description: '' });
  const response = await fetch(parsed, { credentials: 'omit', signal: ctx.signal }).catch(
    (err: unknown) => {
      throw new ToolError(`Could not download ${url}: ${String(err)}`);
    },
  );
  if (!response.ok) throw new ToolError(`Downloading ${url} failed: ${String(response.status)}.`);
  const declared = Number(response.headers.get('content-length') ?? 0);
  if (declared > MAX_BYTES) throw new ToolError('The file is larger than 10 MB.');
  const bytes = new Uint8Array(await response.arrayBuffer());
  if (bytes.length > MAX_BYTES) throw new ToolError('The file is larger than 10 MB.');
  const fromPath = decodeURIComponent(parsed.pathname.split('/').pop() ?? '') || 'download';
  const name = typeof args.name === 'string' && args.name.trim() ? args.name : fromPath;
  return {
    name,
    mimeType: response.headers.get('content-type')?.split(';')[0] ?? guessMimeType(name),
    base64: bytesToBase64(bytes),
    size: bytes.length,
    from: parsed.href,
  };
}

export const uploadFile = defineTool<{
  ref: string;
  name?: string;
  content?: string;
  url?: string;
  screenshot?: boolean;
  attachment?: string;
  saved_file?: string;
}>({
  name: 'upload_file',
  description:
    'Put a file into a file input or drop zone (by ref). The file comes from exactly one of: attachment (the name of a file the user attached), saved_file (the name of one of the user\'s saved files), content (text you write, with name like "notes.txt"), url (downloaded, up to 10 MB), or screenshot: true (the current tab as a JPEG).',
  parameters: {
    type: 'object',
    properties: {
      ref: { type: 'string' },
      name: { type: 'string', description: 'File name, with extension.' },
      content: { type: 'string' },
      url: { type: 'string' },
      screenshot: { type: 'boolean' },
      attachment: { type: 'string', description: 'Name of a file the user attached.' },
      saved_file: { type: 'string', description: "Name of one of the user's saved files." },
    },
    required: ['ref'],
  },
  readOnly: false,
  async run(args, ctx) {
    const ref = stringArg(args, 'ref')
      .trim()
      .replace(/^\[|\]$/g, '');
    const tabId = ctx.tabs.currentTabId;
    const preview = await runInTab(tabId, putFile, [ref, '', '', '', true]);
    if (!preview.ok) throw new ToolError(preview.error);
    const file = await loadFile(args, ctx);
    const where = `[${ref}] ${preview.info.name ? `"${preview.info.name}"` : preview.info.role}`;
    const shown = describeForPerson(preview.info);
    await authorizeCurrentTab(
      ctx,
      'act',
      'upload_file',
      `Upload "${file.name}" (${formatSize(file.size)}, from ${file.from}) to ${shown}`,
      { target: { role: preview.info.role, name: preview.info.name } },
    );
    // The tab may have changed while the user decided.
    await browser.tabs.get(tabId);
    const done = await runInTab(tabId, putFile, [
      ref,
      file.name,
      file.mimeType,
      file.base64,
      false,
    ]);
    if (!done.ok) throw new ToolError(done.error);
    return {
      text: `${done.how === 'input' ? 'Attached' : 'Dropped'} "${file.name}" (${formatSize(file.size)}) on ${where}. ${await settle(ctx)}`,
      summary: `${file.name} → ${shown}`,
    };
  },
});

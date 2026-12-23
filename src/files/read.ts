// Reads files the user attaches, in the side panel. Nothing leaves the
// browser here: text is decoded, images are downscaled on a canvas and PDF
// text is pulled out with pdf.js, which is only loaded when a PDF arrives.
import {
  IMAGE_MAX_SIDE,
  kindOf,
  looksBinary,
  MAX_ATTACHMENT_BYTES,
  MAX_UPLOAD_BYTES,
  MODEL_IMAGE_TYPES,
  formatSize,
  type Attachment,
} from './attachments.ts';

export class AttachmentError extends Error {}

/** Images up to this size are sent as they are, when the type allows. */
const IMAGE_PASSTHROUGH_BYTES = 1.5 * 1024 * 1024;

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(binary);
}

async function blobToDataUrl(blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  return `data:${blob.type || 'application/octet-stream'};base64,${bytesToBase64(bytes)}`;
}

async function imageDataUrl(file: File): Promise<string> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new AttachmentError(`${file.name} is not an image Eves can read.`);
  }
  const { width, height } = bitmap;
  const fits = Math.max(width, height) <= IMAGE_MAX_SIDE;
  if (fits && MODEL_IMAGE_TYPES.has(file.type) && file.size <= IMAGE_PASSTHROUGH_BYTES) {
    bitmap.close();
    return blobToDataUrl(file);
  }
  const scale = Math.min(1, IMAGE_MAX_SIDE / Math.max(width, height));
  const canvas = new OffscreenCanvas(
    Math.max(1, Math.round(width * scale)),
    Math.max(1, Math.round(height * scale)),
  );
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new AttachmentError(`Eves couldn't prepare ${file.name}. Try again.`);
  // JPEG has no transparency: paint it white rather than black.
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return blobToDataUrl(await canvas.convertToBlob({ type: 'image/jpeg', quality: 0.85 }));
}

async function pdfText(bytes: ArrayBuffer): Promise<string> {
  const [pdfjs, worker] = await Promise.all([
    import('pdfjs-dist'),
    import('pdfjs-dist/build/pdf.worker.min.mjs?url'),
  ]);
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
  const task = pdfjs.getDocument({
    data: new Uint8Array(bytes),
    // Text only: no fonts, and no WebAssembly decoders (the extension's CSP
    // does not allow them, and images are not needed).
    disableFontFace: true,
    useSystemFonts: false,
    useWasm: false,
  });
  try {
    const doc = await task.promise;
    const pages: string[] = [];
    for (let n = 1; n <= doc.numPages; n++) {
      const page = await doc.getPage(n);
      const content = await page.getTextContent();
      let text = '';
      for (const item of content.items) {
        if (!('str' in item)) continue;
        text += item.str + (item.hasEOL ? '\n' : '');
      }
      pages.push(`[Page ${String(n)}]\n${text.trim()}`);
      page.cleanup();
    }
    return pages.join('\n\n');
  } finally {
    await task.destroy();
  }
}

/** Reads a file into an attachment, or throws an AttachmentError to show. */
export async function readAttachment(file: File): Promise<Attachment> {
  const kind = kindOf(file.name, file.type);
  if (!kind) {
    throw new AttachmentError(
      `${file.name} is not a type Eves can read. Attach images, PDFs, or text files such as Markdown, CSV, JSON or code.`,
    );
  }
  if (file.size > MAX_ATTACHMENT_BYTES) {
    throw new AttachmentError(
      `${file.name} is ${formatSize(file.size)}. Files can be up to ${formatSize(MAX_ATTACHMENT_BYTES)}.`,
    );
  }
  const bytes = await file.arrayBuffer();
  const mimeType =
    file.type || (kind === 'pdf' ? 'application/pdf' : kind === 'text' ? 'text/plain' : '');
  const base: Attachment = {
    id: crypto.randomUUID(),
    name: file.name || 'pasted',
    mimeType,
    size: file.size,
    kind,
    ...(file.size <= MAX_UPLOAD_BYTES ? { data: bytesToBase64(new Uint8Array(bytes)) } : {}),
  };
  switch (kind) {
    case 'image':
      return { ...base, dataUrl: await imageDataUrl(file) };
    case 'text': {
      const text = new TextDecoder().decode(bytes);
      if (looksBinary(text)) {
        throw new AttachmentError(`${file.name} doesn't look like a text file.`);
      }
      return { ...base, text };
    }
    case 'pdf': {
      let text: string;
      try {
        text = await pdfText(bytes);
      } catch (err) {
        const why = err instanceof Error && err.name === 'PasswordException' ? " It's locked." : '';
        throw new AttachmentError(`Eves couldn't read ${file.name}.${why}`);
      }
      if (!text.replace(/\[Page \d+\]/g, '').trim()) {
        throw new AttachmentError(
          `${file.name} has no text to read. It may be scanned pages, which Eves can't read yet.`,
        );
      }
      return { ...base, text };
    }
  }
}

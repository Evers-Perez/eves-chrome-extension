// What a person reads when a file can't be attached, from
// docs/design/copy-deck-panel.md.
import { getDocument } from 'pdfjs-dist';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AttachmentError, readAttachment } from '../../../src/files/read.ts';

vi.mock('pdfjs-dist', () => ({ GlobalWorkerOptions: {}, getDocument: vi.fn() }));
vi.mock('pdfjs-dist/build/pdf.worker.min.mjs?url', () => ({ default: 'worker.mjs' }));

/** Why a file can't be attached, as shown above the message box. */
async function refusal(file: File): Promise<string> {
  const err: unknown = await readAttachment(file).catch((e: unknown) => e);
  if (!(err instanceof AttachmentError)) throw new Error('Expected an AttachmentError');
  return err.message;
}

/** pdf.js opens the next document with this result. */
function pdfOpens(promise: Promise<unknown>) {
  vi.mocked(getDocument).mockReturnValue({
    promise,
    destroy: () => Promise.resolve(),
  } as unknown as ReturnType<typeof getDocument>);
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('a file that cannot be attached', () => {
  const photo = new File(['x'], 'photo.tiff', { type: 'image/tiff' });
  const report = new File(['x'], 'report.pdf', { type: 'application/pdf' });

  it('is a kind Eves cannot read', async () => {
    expect(await refusal(new File(['MZ'], 'tool.exe'))).toBe(
      'tool.exe is not a type Eves can read. Attach images, PDFs, or text files such as Markdown, CSV, JSON or code.',
    );
  });

  it('is too big', async () => {
    const big = new File([new Uint8Array(21 * 1024 * 1024)], 'big.txt', { type: 'text/plain' });
    expect(await refusal(big)).toBe('big.txt is 21.0 MB. Files can be up to 20.0 MB.');
  });

  it('is a binary file with a text name', async () => {
    expect(await refusal(new File(['a\0b'], 'notes.txt'))).toBe(
      "notes.txt doesn't look like a text file.",
    );
  });

  it('is an image that cannot be opened', async () => {
    vi.stubGlobal('createImageBitmap', () => Promise.reject(new Error('bad image')));
    expect(await refusal(photo)).toBe('photo.tiff is not an image Eves can read.');
  });

  it('is an image that cannot be prepared', async () => {
    vi.stubGlobal('createImageBitmap', () => Promise.resolve({ width: 10, height: 10 }));
    vi.stubGlobal(
      'OffscreenCanvas',
      class {
        getContext() {
          return null;
        }
      },
    );
    expect(await refusal(photo)).toBe("Eves couldn't prepare photo.tiff. Try again.");
  });

  it('is a broken PDF', async () => {
    pdfOpens(Promise.reject(new Error('Invalid PDF structure')));
    expect(await refusal(report)).toBe("Eves couldn't read report.pdf.");
  });

  it('is a locked PDF', async () => {
    const locked = Object.assign(new Error('No password given'), { name: 'PasswordException' });
    pdfOpens(Promise.reject(locked));
    expect(await refusal(report)).toBe("Eves couldn't read report.pdf. It's locked.");
  });

  it('is a PDF without text', async () => {
    const page = { getTextContent: () => Promise.resolve({ items: [] }), cleanup: () => undefined };
    pdfOpens(Promise.resolve({ numPages: 1, getPage: () => Promise.resolve(page) }));
    expect(await refusal(report)).toBe(
      "report.pdf has no text to read. It may be scanned pages, which Eves can't read yet.",
    );
  });
});

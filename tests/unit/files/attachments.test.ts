import { describe, expect, it } from 'vitest';
import { compactTurns, toModelMessages, type Turn } from '../../../src/agent/conversation.ts';
import {
  attachmentParts,
  compactAttachment,
  fileBudgetChars,
  fitAttachments,
  formatFile,
  HISTORY_CAP_CHARS,
  kindOf,
  looksBinary,
  uploadable,
  type Attachment,
} from '../../../src/files/attachments.ts';

const text = (name: string, body: string, extra: Partial<Attachment> = {}): Attachment => ({
  id: name,
  name,
  mimeType: 'text/plain',
  size: body.length,
  kind: 'text',
  text: body,
  ...extra,
});

const image: Attachment = {
  id: 'img',
  name: 'photo.png',
  mimeType: 'image/png',
  size: 2048,
  kind: 'image',
  dataUrl: 'data:image/png;base64,AAAA',
  data: 'AAAA',
};

describe('kindOf', () => {
  it('recognizes text, code, images and PDFs, by type or extension', () => {
    expect(kindOf('notes.md', '')).toBe('text');
    expect(kindOf('data.csv', 'text/csv')).toBe('text');
    expect(kindOf('main.py', 'application/octet-stream')).toBe('text');
    expect(kindOf('x', 'application/json')).toBe('text');
    expect(kindOf('logo.svg', 'image/svg+xml')).toBe('text');
    expect(kindOf('shot.PNG', 'image/png')).toBe('image');
    expect(kindOf('paper.pdf', '')).toBe('pdf');
    expect(kindOf('archive.zip', 'application/zip')).toBeNull();
    expect(kindOf('tool.exe', '')).toBeNull();
  });

  it('spots binary content posing as text', () => {
    expect(looksBinary('hello\nworld\t!')).toBe(false);
    expect(looksBinary('PK\u0003\u0004\0\0\0')).toBe(true);
  });
});

describe('fitAttachments', () => {
  it('gives earlier files their full text and cuts the ones that do not fit', () => {
    const out = fitAttachments(
      [text('a.txt', 'a'.repeat(60)), image, text('b.txt', 'b'.repeat(60))],
      100,
    );
    expect(out[0]?.truncated).toBeUndefined();
    expect(out[1]).toBe(image);
    expect(out[2]?.truncated).toEqual({ shownChars: 40, totalChars: 60 });
    // The full text stays, so removing a file lets the others grow back.
    expect(out[2]?.text).toHaveLength(60);
    expect(fitAttachments(out.slice(2), 100)[0]?.truncated).toBeUndefined();
  });

  it('allows half the context budget for files', () => {
    expect(fileBudgetChars(48_000)).toBe(84_000);
  });
});

describe('formatting for the model', () => {
  it('wraps text in a file tag and says when it was cut', () => {
    expect(formatFile(text('a.txt', 'hello'))).toBe(
      '<file name="a.txt" type="text/plain" size="5 B">\nhello\n</file>',
    );
    const cut = formatFile(
      text('b "x".txt', 'abcdef', { truncated: { shownChars: 3, totalChars: 6 } }),
    );
    expect(cut).toContain('name="b &quot;x&quot;.txt"');
    expect(cut).toContain('truncated="true">\nabc\n[Cut to fit');
    expect(cut).toContain('first 3 of 6 characters');
  });

  it('sends images only to models that can see them', () => {
    expect(attachmentParts([image], true)).toEqual([
      { type: 'text', text: 'Attached image: photo.png' },
      { type: 'image_url', image_url: { url: 'data:image/png;base64,AAAA' } },
    ]);
    const blind = attachmentParts([image], false);
    expect(blind).toHaveLength(1);
    expect(JSON.stringify(blind)).toContain("can't see images");
  });

  it('builds a plain string without images and parts with them', () => {
    const turns: Turn[] = [
      { id: 'u', role: 'user', text: 'Compare these', attachments: [text('a.txt', 'A'), image] },
    ];
    expect(toModelMessages(turns)[0]?.content).toMatch(
      /^<file name="a.txt"[^]*<\/file>\n\n\[The user attached an image[^]*\n\nCompare these$/,
    );
    const parts = toModelMessages(turns, { vision: true })[0]?.content;
    expect(Array.isArray(parts) && parts.map((p) => p.type)).toEqual([
      'text',
      'text',
      'image_url',
      'text',
    ]);
    // A message with only files has no empty text part.
    const filesOnly = toModelMessages([
      { id: 'u', role: 'user', text: '', attachments: [text('a.txt', 'A')] },
    ]);
    expect(filesOnly[0]?.content).not.toMatch(/\n\n$/);
  });
});

describe('saving attachments', () => {
  it('drops the raw bytes and keeps only the text that was sent', () => {
    const saved = compactAttachment(
      text('a.txt', 'abcdef', { truncated: { shownChars: 2, totalChars: 6 }, data: 'xx' }),
    );
    expect(saved.data).toBeUndefined();
    expect(saved.text).toBe('ab');
    expect(formatFile(saved)).toContain('\nab\n[Cut to fit');
  });

  it('keeps only the name of a file over the cap', () => {
    const big = compactAttachment(text('big.txt', 'x'.repeat(HISTORY_CAP_CHARS + 1)));
    expect(big).toMatchObject({ name: 'big.txt', dropped: true });
    expect(big.text).toBeUndefined();
    expect(formatFile(big)).toContain('too large to keep');
  });

  it('compacts the user turns of a conversation', () => {
    const [user] = compactTurns([{ id: 'u', role: 'user', text: 'hi', attachments: [image] }]);
    expect(user?.role === 'user' && user.attachments?.[0]?.data).toBeUndefined();
  });

  it('offers files with bytes for upload', () => {
    expect(uploadable([image, text('a.txt', 'A')])).toEqual([
      { name: 'photo.png', mimeType: 'image/png', size: 2048, base64: 'AAAA' },
    ]);
  });
});

describe('skills in messages', () => {
  it('puts a chosen skill before the request, with its reference files', () => {
    const [message] = toModelMessages([
      {
        id: 'u',
        role: 'user',
        text: 'Draft it',
        skill: { name: 'tone', instructions: 'Be brief.', files: ['reference/example.md'] },
      },
    ]);
    expect(message?.content).toBe(
      'The user chose the skill "tone" for this message. Follow its instructions.\n<skill name="tone">\nBe brief.\n</skill>\nReference files for this skill: reference/example.md. To read one, call load_skill with name "tone" and file set to its path.\n\nDraft it',
    );
  });
});

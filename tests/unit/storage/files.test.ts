import { beforeEach, describe, expect, it } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import { readSavedFile } from '../../../src/agent/saved-files.ts';
import type { Attachment } from '../../../src/files/attachments.ts';
import {
  defaultDescription,
  deleteFile,
  librarySize,
  listFiles,
  loadFileContent,
  matchFiles,
  MAX_SAVED_FILE_BYTES,
  pinnedFiles,
  saveFile,
  savedFileAttachment,
  SavedFileError,
  updateFile,
} from '../../../src/storage/files.ts';

const textFile = (name: string, text: string, extra: Partial<Attachment> = {}): Attachment => ({
  id: 'a',
  name,
  mimeType: 'text/plain',
  size: text.length,
  kind: 'text',
  text,
  data: btoa(text),
  ...extra,
});

describe('saved files', () => {
  beforeEach(() => {
    fakeBrowser.reset();
  });

  it('saves, lists newest first, renames, pins and deletes', async () => {
    const a = await saveFile(textFile('resume.md', '# Ada Lovelace\nAnalyst'), 1);
    const b = await saveFile(textFile('prices.csv', 'item,price'), 2);
    expect((await listFiles()).map((f) => f.name)).toEqual(['prices.csv', 'resume.md']);
    expect(a).toMatchObject({ pinned: false, description: 'Ada Lovelace', addedAt: 1 });
    expect(await loadFileContent(a.id)).toEqual({
      text: '# Ada Lovelace\nAnalyst',
      data: btoa('# Ada Lovelace\nAnalyst'),
    });

    await updateFile(a.id, { name: ' cv.md ', pinned: true, description: '  My   CV ' });
    expect(pinnedFiles(await listFiles())).toMatchObject([{ name: 'cv.md', description: 'My CV' }]);
    await expect(updateFile(a.id, { name: ' ' })).rejects.toThrow(SavedFileError);

    await deleteFile(b.id);
    expect((await listFiles()).map((f) => f.name)).toEqual(['cv.md']);
    expect(await loadFileContent(b.id)).toBeNull();
    expect(librarySize(await listFiles())).toBe(22);
  });

  it('refuses files over the size limit or without their bytes', async () => {
    await expect(
      saveFile(textFile('big.txt', 'x', { size: MAX_SAVED_FILE_BYTES + 1 })),
    ).rejects.toThrow(/larger than 10 MB/);
    const { data: _data, ...noBytes } = textFile('a.txt', 'x');
    await expect(saveFile(noBytes)).rejects.toThrow(
      new SavedFileError("a.txt can't be saved. Its contents aren't available."),
    );
  });

  it('turns a saved file back into an attachment', async () => {
    const saved = await saveFile(textFile('notes.txt', 'hello'));
    expect(await savedFileAttachment(saved)).toMatchObject({
      name: 'notes.txt',
      kind: 'text',
      text: 'hello',
      data: btoa('hello'),
      savedId: saved.id,
    });
  });

  it('starts the description from the content', () => {
    expect(defaultDescription({ kind: 'pdf', text: '[Page 1]\n  Invoice 2041\nTotal' })).toBe(
      'Invoice 2041',
    );
    expect(defaultDescription({ kind: 'image' })).toBe('An image');
    expect(defaultDescription({ kind: 'text', text: 'x'.repeat(150) })).toHaveLength(100);
  });

  it('matches names for the @ menu, best first', async () => {
    await saveFile(textFile('my-resume.pdf', 'a'));
    await saveFile(textFile('resume.md', 'b'));
    await saveFile(textFile('prices.csv', 'c'));
    expect(matchFiles(await listFiles(), 'res').map((f) => f.name)).toEqual([
      'resume.md',
      'my-resume.pdf',
    ]);
  });

  it('lets the model read a pinned file, cut to the budget', async () => {
    const saved = await saveFile(textFile('rates.csv', 'zone,price\nEU,4\nUS,6'));
    const pinned = [{ ...saved, pinned: true }];
    const read = await readSavedFile(
      pinned,
      { name: 'RATES.csv' },
      {
        vision: false,
        budgetChars: 12,
      },
    );
    expect(read.name).toBe('rates.csv');
    expect(read.text).toContain(
      '<file name="rates.csv" type="text/plain" size="20 B" truncated="true">',
    );
    expect(read.text).toContain('zone,price\nE\n[Cut to fit');
    await expect(
      readSavedFile(pinned, { name: 'other' }, { vision: false, budgetChars: 100 }),
    ).rejects.toThrow(/Pinned: rates\.csv/);
  });

  it('gives images to models that can see them', async () => {
    const saved = await saveFile({
      id: 'i',
      name: 'map.png',
      mimeType: 'image/png',
      size: 4,
      kind: 'image',
      dataUrl: 'data:image/png;base64,AAAA',
      data: 'AAAA',
    });
    const opts = { budgetChars: 100 };
    expect(await readSavedFile([saved], { name: 'map.png' }, { ...opts, vision: true })).toEqual({
      text: 'Image: map.png',
      image: 'data:image/png;base64,AAAA',
      name: 'map.png',
    });
    expect(
      (await readSavedFile([saved], { name: 'map.png' }, { ...opts, vision: false })).text,
    ).toMatch(/can't see images/);
  });
});

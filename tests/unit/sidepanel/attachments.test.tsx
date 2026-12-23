// @vitest-environment jsdom
// The text on attached files, from docs/design/copy-deck-panel.md.
import { act, cleanup, render, renderHook, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import {
  AttachmentChips,
  SentAttachments,
  useAttachments,
} from '../../../src/entrypoints/sidepanel/Attachments.tsx';
import type { Attachment } from '../../../src/files/attachments.ts';
import type { SavedFile } from '../../../src/storage/files.ts';

const notes: Attachment = {
  id: 'n1',
  name: 'notes.txt',
  mimeType: 'text/plain',
  size: 5000,
  kind: 'text',
  text: 'x'.repeat(3430),
  data: 'eA==',
};
const cutNotes: Attachment = { ...notes, truncated: { shownChars: 1750, totalChars: 3430 } };
const invoice: Attachment = {
  ...notes,
  id: 'p1',
  name: 'invoice.pdf',
  mimeType: 'application/pdf',
  kind: 'pdf',
};
const photo: Attachment = {
  id: 'i1',
  name: 'photo.png',
  mimeType: 'image/png',
  size: 2048,
  kind: 'image',
};

beforeEach(() => {
  fakeBrowser.reset();
});
afterEach(cleanup);

describe('a file above the message box', () => {
  function showFiles(files: Attachment[], vision = true) {
    render(
      <AttachmentChips
        files={files}
        vision={vision}
        contextBudget={10_000}
        onRemove={() => undefined}
        onKeep={() => undefined}
      />,
    );
  }

  it('shows its size, its tokens and its share of the context', () => {
    showFiles([notes]);
    const details = '5 KB · ~1.0K tokens, 10% of context';
    expect(screen.getByTitle(details).textContent).toBe(details);
  });

  it('says first that it was cut', () => {
    showFiles([cutNotes]);
    const details = 'Cut to fit · 5 KB · ~520 tokens';
    expect(screen.getByTitle(details).textContent).toBe(details);
  });

  it("says first that an image won't be sent", () => {
    showFiles([photo], false);
    const details = "Won't be sent · 2 KB";
    expect(screen.getByTitle(details).textContent).toBe(details);
  });

  it('starts with the kind of file for a screen reader', () => {
    showFiles([photo, invoice, notes]);
    expect(screen.getAllByRole('listitem').map((li) => li.textContent)).toEqual([
      expect.stringMatching(/^Image: photo\.png/),
      expect.stringMatching(/^PDF: invoice\.pdf/),
      expect.stringMatching(/^Text: notes\.txt/),
    ]);
  });

  it('says where the Save button puts it', () => {
    showFiles([notes]);
    const save = screen.getByRole('button', { name: 'Save notes.txt to Saved files' });
    expect(save.textContent).toBe('Save');
    expect(save.title).toBe('Save to Saved files');
  });
});

describe('a file on a sent message', () => {
  const chips = () => screen.getAllByRole('listitem').map((li) => li.textContent.trim());

  it('starts with the kind of file for a screen reader', () => {
    render(<SentAttachments files={[photo, invoice, notes]} />);
    expect(chips()).toEqual(['Image: photo.png', 'PDF: invoice.pdf', 'Text: notes.txt']);
  });

  it('says that it was cut, or was too large to store', () => {
    render(<SentAttachments files={[cutNotes, { ...photo, dropped: true }]} />);
    expect(chips()).toEqual([
      'Text: notes.txt · cut to fit',
      'Image: photo.png · too large to store',
    ]);
  });
});

describe('an error from attaching or saving a file', () => {
  const hook = () => renderHook(() => useAttachments()).result;
  const saved: SavedFile = {
    id: 's1',
    name: 'lease.txt',
    mimeType: 'text/plain',
    size: 10,
    kind: 'text',
    addedAt: 0,
    pinned: false,
    description: '',
  };

  it('says Eves could not read a file that fails to open', async () => {
    const moved = new File(['x'], 'moved.txt', { type: 'text/plain' });
    moved.arrayBuffer = () => Promise.reject(new Error('The file was moved'));
    const attachments = hook();
    await act(() => attachments.current.add([moved]));
    expect(attachments.current.errors).toEqual([
      "Eves couldn't read the file. (The file was moved)",
    ]);
  });

  it('keeps the words written for the person when the file is refused', async () => {
    const attachments = hook();
    await act(() => attachments.current.add([new File(['a\0b'], 'data.txt')]));
    expect(attachments.current.errors).toEqual(["data.txt doesn't look like a text file."]);
  });

  it('says Eves could not attach a saved file when the browser fails to read it', async () => {
    vi.spyOn(fakeBrowser.storage.local, 'get').mockRejectedValue(new Error('IO error'));
    const attachments = hook();
    await act(() => attachments.current.reference(saved));
    expect(attachments.current.errors).toEqual([
      "Eves couldn't attach the saved file. Try again. (IO error)",
    ]);
  });

  it('keeps the words written for the person when a saved file is missing', async () => {
    const attachments = hook();
    await act(() => attachments.current.reference(saved));
    expect(attachments.current.errors).toEqual(['lease.txt is missing from your saved files.']);
  });

  it('says Eves could not save a file when the browser fails to write it', async () => {
    vi.spyOn(fakeBrowser.storage.local, 'set').mockRejectedValue(new Error('Disk full'));
    const attachments = hook();
    await act(() => attachments.current.keep(notes));
    expect(attachments.current.errors).toEqual([
      "Eves couldn't save the file. Try again. (Disk full)",
    ]);
  });

  it('keeps the words written for the person when a file is too large to save', async () => {
    const attachments = hook();
    await act(() => attachments.current.keep({ ...notes, size: 11 * 1024 * 1024 }));
    expect(attachments.current.errors).toEqual([
      'notes.txt is larger than 10 MB, the most a saved file can be.',
    ]);
  });
});

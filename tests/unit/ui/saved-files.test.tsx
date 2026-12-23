// @vitest-environment jsdom
// What the Saved files list says, from docs/design/copy-deck-panel.md. The
// side panel and the settings page both show it.
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import type { Attachment } from '../../../src/files/attachments.ts';
import { saveFile } from '../../../src/storage/files.ts';
import { SavedFiles } from '../../../src/ui/SavedFiles.tsx';

const attachment = (name: string): Attachment => ({
  id: name,
  name,
  mimeType: 'text/plain',
  size: 7,
  kind: 'text',
  text: 'Otters.',
  data: btoa('Otters.'),
});

beforeEach(() => {
  fakeBrowser.reset();
});
afterEach(cleanup);

describe('adding files', () => {
  const HINT =
    "Type @ in a message to attach a file, or pin it so the model can read it when it's relevant.";
  const EMPTY = 'Files you save here stay in this browser. Drop files here or use Add files.';
  const paragraphs = (container: HTMLElement) =>
    [...container.querySelectorAll('p')].map((p) => p.textContent);

  it('explains @ and Pin under the Add files button, with files and without', async () => {
    const { container } = render(<SavedFiles />);
    expect(await screen.findByRole('button', { name: 'Add files' })).toBeDefined();
    expect(screen.getByLabelText('Files to add')).toBeDefined();
    expect(paragraphs(container)).toEqual([HINT, EMPTY]);

    await saveFile(attachment('cv.txt'));
    await screen.findByRole('listitem');
    expect(paragraphs(container)).toEqual([HINT]);
  });
});

describe('an error in the saved files', () => {
  const failStorage = () =>
    vi.spyOn(fakeBrowser.storage.local, 'set').mockRejectedValue(new Error('Quota exceeded.'));

  async function add(name: string, content: string) {
    render(<SavedFiles />);
    const file = new File([content], name, { type: 'text/plain' });
    fireEvent.change(await screen.findByLabelText('Files to add'), { target: { files: [file] } });
    return (await screen.findByRole('alert')).textContent;
  }

  async function rename(name: string) {
    render(<SavedFiles />);
    fireEvent.click(await screen.findByRole('button', { name: 'Rename cv.txt' }));
    const field = screen.getByLabelText('New name for cv.txt');
    fireEvent.change(field, { target: { value: name } });
    fireEvent.keyDown(field, { key: 'Enter' });
    return (await screen.findByRole('alert')).textContent;
  }

  it('says that a file was not added when the cause is unknown', async () => {
    failStorage();
    expect(await add('cv.txt', 'Otters.')).toBe(
      "Eves couldn't add the file. Try again. (Quota exceeded.)",
    );
  });

  it('says that a file was not renamed when the cause is unknown', async () => {
    await saveFile(attachment('cv.txt'));
    failStorage();
    expect(await rename('resume.txt')).toBe(
      "Eves couldn't rename the file. Try again. (Quota exceeded.)",
    );
  });

  it('shows an error written for the person as it is', async () => {
    expect(await add('cv.txt', '\0\0\0\0')).toBe("cv.txt doesn't look like a text file.");
    cleanup();
    await saveFile(attachment('cv.txt'));
    expect(await rename(' ')).toBe('A file needs a name.');
  });
});

describe('the pin button of a saved file', () => {
  it('names what a click will do, and the details say when the file is pinned', async () => {
    await saveFile(attachment('cv.txt'));
    const { container } = render(<SavedFiles />);
    const row = within(await screen.findByRole('listitem'));

    const pin = row.getByRole('button', { name: 'Pin cv.txt' });
    expect(pin.textContent).toBe('Pin');
    expect(pin.title).toBe('Pin file');
    expect(row.getByText(/^Text · 7 B · added /).textContent).not.toMatch(/pinned/);

    fireEvent.click(pin);
    const unpin = await row.findByRole('button', { name: 'Unpin cv.txt' });
    expect(unpin.textContent).toBe('Unpin');
    expect(unpin.title).toBe('Unpin file');
    expect(row.getByText(/^Text · 7 B · added /).textContent).toMatch(/ · pinned$/);
    expect(container.querySelector('[aria-pressed]')).toBeNull();

    fireEvent.click(unpin);
    expect(await row.findByRole('button', { name: 'Pin cv.txt' })).toBeDefined();
  });
});

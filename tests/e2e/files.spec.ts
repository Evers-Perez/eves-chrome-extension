import { readFileSync } from 'node:fs';
import type { Page } from '@playwright/test';
import { expect, test } from './fixtures.ts';
import { chatBodies, send, setUpAgent } from './agent-helpers.ts';

const shop = readFileSync(new URL('../fixtures/shop.html', import.meta.url), 'utf8');
const upload = readFileSync(new URL('../fixtures/upload.html', import.meta.url), 'utf8');

const file = (name: string, text: string) => ({
  name,
  mimeType: name.endsWith('.csv') ? 'text/csv' : 'text/plain',
  buffer: Buffer.from(text),
});

/** Opens the Saved files view and saves files into it. */
async function saveFiles(panel: Page, files: ReturnType<typeof file>[]) {
  await panel.getByRole('button', { name: 'Saved files', exact: true }).click();
  const view = panel.getByRole('region', { name: 'Saved files', exact: true });
  await view.getByLabel('Files to add').setInputFiles(files);
  await expect(view.getByRole('list', { name: 'Saved files' }).getByRole('listitem')).toHaveCount(
    files.length,
  );
  return view;
}

test('the Saved files view keeps files to rename, pin, preview, download and delete', async ({
  context,
  extensionId,
  llm,
}) => {
  llm.setPage('/shop', shop);
  const { panel } = await setUpAgent(context, extensionId, llm, { path: '/shop', mode: 'chat' });
  const view = await saveFiles(panel, [
    file('resume.txt', 'Ada Lovelace\nAnalyst, 1843'),
    file('rates.csv', 'zone,price\nEU,4'),
  ]);
  await expect(view.locator('.saved-files-total')).toHaveText('2 files, 41 B of 200.0 MB');
  const list = view.getByRole('list', { name: 'Saved files' });
  await expect(list.getByRole('listitem').first()).toContainText(/rates\.csv.*Text · 15 B/);

  await view.getByRole('button', { name: 'Rename resume.txt' }).click();
  await view.getByLabel('New name for resume.txt').fill('cv.txt');
  await panel.keyboard.press('Enter');
  await expect(list).toContainText('cv.txt');

  await view.getByRole('button', { name: 'Pin cv.txt', exact: true }).click();
  await expect(view.getByRole('button', { name: 'Unpin cv.txt', exact: true })).toBeVisible();
  const description = view.getByLabel('What the model sees about it');
  await expect(description).toHaveValue('Ada Lovelace');
  await description.fill('My CV, for job applications');
  await description.press('Enter');

  await view.getByRole('button', { name: 'Preview rates.csv' }).click();
  await expect(view.locator('.file-preview')).toHaveText('zone,price\nEU,4');

  const download = panel.waitForEvent('download');
  await view.getByRole('button', { name: 'Download cv.txt' }).click();
  const saved = await download;
  expect(saved.suggestedFilename()).toBe('cv.txt');
  expect(readFileSync(await saved.path(), 'utf8')).toBe('Ada Lovelace\nAnalyst, 1843');

  await view.getByRole('button', { name: 'Delete rates.csv' }).click();
  await expect(list.getByRole('listitem')).toHaveCount(1);

  // The settings page shows the same files.
  const options = await context.newPage();
  await options.goto(`chrome-extension://${extensionId}/options.html`);
  const section = options.getByRole('region', { name: 'Saved files' });
  await expect(section.getByRole('listitem')).toHaveText([/cv\.txt.* · pinned\s*Unpin/]);
  await expect(
    section.getByText('Type @ in a message to attach a file, or pin it so the model can read it'),
  ).toBeVisible();
  await expect(section.getByLabel('What the model sees about it')).toHaveValue(
    'My CV, for job applications',
  );
});

test('@ adds a saved file to a message, and attached files can be saved', async ({
  context,
  extensionId,
  llm,
}) => {
  llm.setPage('/shop', shop);
  const { panel } = await setUpAgent(context, extensionId, llm, { path: '/shop', mode: 'chat' });
  await saveFiles(panel, [file('resume.txt', 'Ada Lovelace, analyst')]);
  await panel.getByRole('button', { name: 'Back to chat' }).click();

  const box = panel.getByLabel('Message', { exact: true });
  await box.fill('Shorten @res');
  const menu = panel.getByRole('listbox', { name: 'Saved files' });
  await expect(menu.getByRole('option')).toHaveText([/@resume\.txt\s*Saved file/]);
  await box.press('Enter');
  await expect(box).toHaveValue('Shorten ');
  const chips = panel.locator('.composer').getByRole('list', { name: 'Attached files' });
  await expect(chips.getByRole('listitem')).toContainText(/resume\.txt.*Saved/);

  llm.enqueue({ content: 'Ada Lovelace: analyst.' });
  await box.fill('Shorten this');
  await box.press('Enter');
  await expect(panel.getByText('Ada Lovelace: analyst.')).toBeVisible();
  expect(String(chatBodies(llm).at(-1)?.messages.at(-1)?.content)).toContain(
    '<file name="resume.txt" type="text/plain" size="21 B">\nAda Lovelace, analyst\n</file>',
  );

  // An attached file can go to the saved files from its chip.
  await panel.getByLabel('Files to attach').setInputFiles(file('notes.txt', 'Buy slate'));
  await panel.getByRole('button', { name: 'Save notes.txt to Saved files' }).click();
  await expect(chips.getByRole('listitem')).toContainText(/notes\.txt.*Saved/);
  const names = await panel.evaluate(async () => {
    const { files } = await chrome.storage.local.get<{ files: { name: string }[] }>('files');
    return files.map((f) => f.name);
  });
  expect(names).toEqual(['notes.txt', 'resume.txt']);
});

test('the model reads a pinned file when it is relevant', async ({ context, extensionId, llm }) => {
  llm.setPage('/shop', shop);
  const { panel } = await setUpAgent(context, extensionId, llm, { path: '/shop', mode: 'chat' });
  const view = await saveFiles(panel, [file('lease.txt', 'Rent is due on the 1st.')]);
  await view.getByRole('button', { name: 'Pin lease.txt' }).click();
  await expect(view.getByLabel('What the model sees about it')).toBeVisible();
  await view.getByRole('button', { name: 'Back to chat' }).click();

  llm.enqueue(
    { toolCalls: [{ name: 'read_saved_file', arguments: { name: 'lease.txt' } }] },
    { content: 'Your rent is due on the 1st.' },
  );
  await send(panel, 'When is my rent due?');
  await expect(panel.getByText('Your rent is due on the 1st.')).toBeVisible();
  await expect(panel.getByRole('list', { name: 'Used for this reply' })).toHaveText(
    'Used saved file: lease.txt',
  );
  const [first, second] = chatBodies(llm);
  expect(first?.messages[0]?.content).toContain('- lease.txt (23 B): Rent is due on the 1st.');
  expect(JSON.stringify(second?.messages)).toContain('Rent is due on the 1st.');
});

test('a browse task uploads a saved file to the page', async ({ context, extensionId, llm }) => {
  llm.setPage('/upload', upload);
  const { site, panel } = await setUpAgent(context, extensionId, llm, {
    path: '/upload',
    permissions: { sites: { '127.0.0.1': 'allow' } },
  });
  await saveFiles(panel, [file('cover.txt', 'Dear hiring team')]);
  await panel.getByRole('button', { name: 'Back to chat' }).click();
  llm.enqueue(
    { toolCalls: [{ name: 'read_page', arguments: {} }] },
    { toolCalls: [{ name: 'upload_file', arguments: { ref: 'e1', saved_file: 'cover.txt' } }] },
    { content: 'Uploaded your cover letter.' },
  );
  await send(panel, 'Upload my cover letter from my files.');
  const dialog = panel.getByRole('alertdialog', { name: 'Approve this action?' });
  await expect(
    dialog.getByText(/Upload "cover\.txt" \(16 B, from your saved files\)/),
  ).toBeVisible();
  await dialog.getByRole('button', { name: 'Allow once' }).click();
  await expect(panel.getByText('Uploaded your cover letter.')).toBeVisible();
  await expect(site.locator('#out')).toHaveText('input: cover.txt text/plain 16 Dear hiring team');
});

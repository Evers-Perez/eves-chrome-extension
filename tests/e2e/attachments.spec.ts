import { readFileSync } from 'node:fs';
import type { Page } from '@playwright/test';
import { expect, test } from './fixtures.ts';
import { chatBodies, send, setUpAgent } from './agent-helpers.ts';

const shop = readFileSync(new URL('../fixtures/shop.html', import.meta.url), 'utf8');
const upload = readFileSync(new URL('../fixtures/upload.html', import.meta.url), 'utf8');
const pdf = readFileSync(new URL('../fixtures/invoice.pdf', import.meta.url));
const png = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);

async function attach(panel: Page, files: { name: string; mimeType: string; buffer: Buffer }[]) {
  await panel.getByLabel('Files to attach').setInputFiles(files);
}

function lastUserContent(llm: Parameters<typeof chatBodies>[0]): unknown {
  return chatBodies(llm)
    .at(-1)
    ?.messages.filter((m) => m.role === 'user')
    .at(-1)?.content;
}

test('attaches text, PDF and image files to a chat message', async ({
  context,
  extensionId,
  llm,
}) => {
  llm.setPage('/shop', shop);
  const { panel } = await setUpAgent(context, extensionId, llm, { path: '/shop', mode: 'chat' });

  await attach(panel, [
    { name: 'notes.md', mimeType: 'text/markdown', buffer: Buffer.from('# Notes\nBuy slate.') },
    { name: 'invoice.pdf', mimeType: 'application/pdf', buffer: pdf },
    { name: 'photo.png', mimeType: 'image/png', buffer: png },
    { name: 'tool.exe', mimeType: 'application/octet-stream', buffer: Buffer.from('MZ') },
  ]);
  await expect(panel.getByRole('alert')).toContainText('tool.exe is not a type Eves can read');
  const chips = panel.locator('.composer').getByRole('list', { name: 'Attached files' });
  await expect(chips.getByRole('listitem')).toHaveCount(3);
  await expect(chips.getByRole('listitem').first()).toContainText(/notes\.md.*18 B.*tokens/);
  // mock-text can't see images: the panel says so before sending.
  await expect(panel.getByRole('status').filter({ hasText: "can't see images" })).toHaveText(
    "mock-text can't see images, so photo.png won't be sent. Pick a model that accepts images, or set Screenshots to Always in the settings if this one does.",
  );
  await expect(chips.getByRole('listitem').nth(2)).toContainText("Won't be sent · 70 B");

  llm.enqueue({ content: 'The invoice total is 42.50 EUR.' });
  await send(panel, 'What do I owe?');
  await expect(panel.getByText('The invoice total is 42.50 EUR.')).toBeVisible();
  await expect(chips).toHaveCount(0);

  const content = lastUserContent(llm);
  expect(typeof content).toBe('string');
  expect(content).toContain('<file name="notes.md" type="text/markdown" size="18 B">\n# Notes');
  expect(content).toContain('<file name="invoice.pdf" type="application/pdf"');
  expect(content).toContain('Total due: 42.50 EUR');
  expect(content).toContain("photo.png, but this model can't see images");
  expect(String(content).endsWith('What do I owe?')).toBe(true);

  // The sent message lists its files, and they survive a reload.
  const sent = panel.locator('.message.user').getByRole('list', { name: 'Attached files' });
  await expect(sent.getByRole('listitem')).toHaveText([/notes\.md/, /invoice\.pdf/, /photo\.png/]);
  await panel.reload();
  await expect(sent.getByRole('listitem')).toHaveCount(3);
});

test('sends a dropped image to a model that can see it', async ({ context, extensionId, llm }) => {
  llm.setPage('/shop', shop);
  const { panel } = await setUpAgent(context, extensionId, llm, {
    path: '/shop',
    mode: 'chat',
    model: 'mock-vision',
  });
  await panel.evaluate((base64) => {
    const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
    const data = new DataTransfer();
    data.items.add(new File([bytes], 'dot.png', { type: 'image/png' }));
    const target = document.querySelector('.messages');
    for (const type of ['dragover', 'drop']) {
      target?.dispatchEvent(
        new DragEvent(type, { dataTransfer: data, bubbles: true, cancelable: true }),
      );
    }
  }, png.toString('base64'));
  const chips = panel.locator('.composer').getByRole('list', { name: 'Attached files' });
  await expect(chips.getByRole('listitem')).toContainText(/dot\.png.*1\.2K tokens/);

  llm.enqueue({ content: 'A single dot.' });
  // Files alone can be sent, without a question.
  await panel.getByRole('button', { name: 'Send' }).click();
  await expect(panel.getByText('A single dot.')).toBeVisible();
  expect(lastUserContent(llm)).toEqual([
    { type: 'text', text: 'Attached image: dot.png' },
    { type: 'image_url', image_url: { url: `data:image/png;base64,${png.toString('base64')}` } },
  ]);
});

test('cuts a file that does not fit the context budget and warns', async ({
  context,
  extensionId,
  llm,
}) => {
  llm.setPage('/shop', shop);
  const { panel } = await setUpAgent(context, extensionId, llm, {
    path: '/shop',
    mode: 'chat',
    agent: { contextBudget: 1000 },
  });
  await attach(panel, [
    { name: 'long.txt', mimeType: 'text/plain', buffer: Buffer.from('word '.repeat(1000)) },
  ]);
  const chip = panel
    .locator('.composer')
    .getByRole('list', { name: 'Attached files' })
    .getByRole('listitem');
  await expect(chip).toContainText('Cut to fit · 5 KB · ~520 tokens');
  await panel.getByRole('button', { name: 'Remove long.txt' }).click();
  await expect(chip).toHaveCount(0);

  await attach(panel, [
    { name: 'long.txt', mimeType: 'text/plain', buffer: Buffer.from('word '.repeat(1000)) },
  ]);
  // Sending waits until the file has been read.
  await expect(chip).toHaveCount(1);
  llm.enqueue({ content: 'Many words.' });
  await send(panel, 'What is this?');
  await expect(panel.getByText('Many words.')).toBeVisible();
  const content = String(lastUserContent(llm));
  expect(content).toContain('truncated="true"');
  expect(content).toContain('[Cut to fit the context budget: this is the first 1,750 of 5,000');
});

test('the hidden kind words of many files do not make the panel scroll', async ({
  context,
  extensionId,
  llm,
}) => {
  llm.setPage('/shop', shop);
  const { panel } = await setUpAgent(context, extensionId, llm, { path: '/shop', mode: 'chat' });
  await panel.setViewportSize({ width: 360, height: 400 });
  const list = panel.locator('.message.user').getByRole('list', { name: 'Attached files' });
  for (const round of [1, 2, 3, 4]) {
    await attach(
      panel,
      [1, 2, 3, 4].map((n) => ({
        name: `quarterly-planning-notes-${String(round)}-${String(n)}.md`,
        mimeType: 'text/markdown',
        buffer: Buffer.from('# Notes'),
      })),
    );
    await expect(panel.locator('.composer').getByRole('listitem')).toHaveCount(4);
    llm.enqueue({ content: `Read round ${String(round)}.` });
    await send(panel, 'Read these.');
    await expect(panel.getByText(`Read round ${String(round)}.`)).toBeVisible();
  }
  await expect(list.getByRole('listitem')).toHaveCount(16);

  const overflow = (selector: string) =>
    panel.locator(selector).evaluate((el) => el.scrollHeight - el.clientHeight);
  // The conversation scrolls inside the panel. The panel itself never does.
  expect(await overflow('.messages')).toBeGreaterThan(0);
  expect(await overflow('html')).toBe(0);
});

test('a browse task uploads an attached file to the page', async ({
  context,
  extensionId,
  llm,
}) => {
  llm.setPage('/upload', upload);
  const { site, panel } = await setUpAgent(context, extensionId, llm, {
    path: '/upload',
    permissions: { sites: { '127.0.0.1': 'allow' } },
  });
  await attach(panel, [
    { name: 'resume.txt', mimeType: 'text/plain', buffer: Buffer.from('Ada Lovelace, analyst') },
  ]);
  await expect(panel.getByRole('button', { name: 'Remove resume.txt' })).toBeVisible();
  llm.enqueue(
    { toolCalls: [{ name: 'read_page', arguments: {} }] },
    { toolCalls: [{ name: 'upload_file', arguments: { ref: 'e1', attachment: 'resume.txt' } }] },
    { content: 'Uploaded your resume.' },
  );
  await send(panel, 'Upload my resume here.');

  const dialog = panel.getByRole('alertdialog', { name: 'Approve this action?' });
  await expect(
    dialog.getByText(/Upload "resume\.txt" \(21 B, from a file you attached\)/),
  ).toBeVisible();
  const system = chatBodies(llm)[0]?.messages[0]?.content;
  expect(system).toContain('call upload_file with attachment set to its name');
  expect(system).toContain('- resume.txt (text/plain, 21 B)');
  await dialog.getByRole('button', { name: 'Allow once' }).click();
  await expect(panel.getByText('Uploaded your resume.')).toBeVisible();
  await expect(site.locator('#out')).toHaveText(
    'input: resume.txt text/plain 21 Ada Lovelace, analys',
  );
});

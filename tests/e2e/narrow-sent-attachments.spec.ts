// The files on a sent message, at Chrome's narrowest side panel width.
import type { BrowserContext, Locator, Page } from '@playwright/test';
import type { MockLlmServer } from '../mock-llm/server.ts';
import { send, setUpAgent } from './agent-helpers.ts';
import { expect, test } from './fixtures.ts';

const WIDTH = 320;
const LONG_NAME = `${'quarterly-planning-notes-'.repeat(3).slice(0, 57)}.md`;

/** The panel in Chat, 320 px wide, after a message with one text file was sent. */
async function sendFile(
  context: BrowserContext,
  extensionId: string,
  llm: MockLlmServer,
  file: { name: string; text: string; contextBudget?: number },
) {
  llm.setPage('/page', '<!doctype html><title>Page</title><h1>Page</h1>');
  const { panel } = await setUpAgent(context, extensionId, llm, {
    path: '/page',
    mode: 'chat',
    agent: file.contextBudget ? { contextBudget: file.contextBudget } : {},
  });
  await panel.setViewportSize({ width: WIDTH, height: 720 });
  await panel
    .getByLabel('Files to attach')
    .setInputFiles([{ name: file.name, mimeType: 'text/plain', buffer: Buffer.from(file.text) }]);
  // Sending waits until the file has been read.
  await expect(panel.getByRole('button', { name: `Remove ${file.name}` })).toBeVisible();
  llm.enqueue({ content: 'Read it.' });
  await send(panel, 'What is this?');
  await expect(panel.getByText('Read it.')).toBeVisible();

  const chip = panel
    .locator('.message.user')
    .getByRole('list', { name: 'Attached files' })
    .getByRole('listitem');
  await expect(chip).toHaveCount(1);
  return {
    panel,
    chip,
    name: chip.locator('.sent-attachment-name'),
    note: chip.locator('.sent-attachment-note'),
  };
}

function widths(element: Locator) {
  return element.evaluate((el) => ({ scroll: el.scrollWidth, client: el.clientWidth }));
}

function edges(element: Locator) {
  return element.evaluate((el) => {
    const { left, right } = el.getBoundingClientRect();
    return { left, right };
  });
}

async function expectChipInsidePanel(panel: Page, chip: Locator) {
  const page = await widths(panel.locator('html'));
  expect(page.client).toBe(WIDTH);
  expect(page.scroll).toBeLessThanOrEqual(page.client);
  const box = await edges(chip);
  expect(box.left).toBeGreaterThanOrEqual(0);
  expect(box.right).toBeLessThanOrEqual(WIDTH);
  expect((await edges(chip.locator('svg'))).left).toBeGreaterThanOrEqual(0);
}

async function expectCut(name: Locator) {
  const shown = await widths(name);
  expect(shown.client).toBeGreaterThan(0);
  expect(shown.scroll).toBeGreaterThan(shown.client);
  await expect(name).toHaveCSS('text-overflow', 'ellipsis');
}

test('a sent file shows its whole name at 320 px', async ({ context, extensionId, llm }) => {
  const { panel, chip, name } = await sendFile(context, extensionId, llm, {
    name: 'notes.md',
    text: '# Notes',
  });

  await expectChipInsidePanel(panel, chip);
  const shown = await widths(name);
  expect(shown.client).toBeGreaterThan(0);
  expect(shown.scroll).toBeLessThanOrEqual(shown.client);
});

test('a long name on a sent file is cut to keep the chip in the panel at 320 px', async ({
  context,
  extensionId,
  llm,
}) => {
  expect(LONG_NAME).toHaveLength(60);
  const { panel, chip, name } = await sendFile(context, extensionId, llm, {
    name: LONG_NAME,
    text: '# Notes',
  });

  await expectChipInsidePanel(panel, chip);
  await expectCut(name);
});

test('a sent file that was cut to fit says so after its cut name at 320 px', async ({
  context,
  extensionId,
  llm,
}) => {
  const { panel, chip, name, note } = await sendFile(context, extensionId, llm, {
    name: LONG_NAME,
    text: 'word '.repeat(1000),
    contextBudget: 1000,
  });

  await expectChipInsidePanel(panel, chip);
  await expectCut(name);
  await expect(note).toHaveText('· cut to fit');
  const shown = await widths(note);
  expect(shown.scroll).toBeLessThanOrEqual(shown.client);
  expect((await edges(note)).right).toBeLessThanOrEqual((await edges(chip)).right);
});

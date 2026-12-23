// The files waiting above the composer, at Chrome's narrowest side panel width.
import type { BrowserContext, Locator, Page } from '@playwright/test';
import type { MockLlmServer } from '../mock-llm/server.ts';
import { setUpAgent } from './agent-helpers.ts';
import { expect, test } from './fixtures.ts';

const WIDTH = 320;
const png = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);

/** The panel in Chat, 320 px wide, with a file attached: a small text file by default. */
async function attachFile(
  context: BrowserContext,
  extensionId: string,
  llm: MockLlmServer,
  name: string,
  file: { mimeType?: string; buffer?: Buffer; contextBudget?: number } = {},
) {
  llm.setPage('/page', '<!doctype html><title>Page</title><h1>Page</h1>');
  const { panel } = await setUpAgent(context, extensionId, llm, {
    path: '/page',
    mode: 'chat',
    agent: file.contextBudget ? { contextBudget: file.contextBudget } : {},
  });
  await panel.setViewportSize({ width: WIDTH, height: 720 });
  await panel.getByLabel('Files to attach').setInputFiles([
    {
      name,
      mimeType: file.mimeType ?? 'text/plain',
      buffer: file.buffer ?? Buffer.from('# Notes'),
    },
  ]);
  const remove = panel.getByRole('button', { name: `Remove ${name}` });
  await expect(remove).toBeVisible();
  return {
    panel,
    remove,
    name: panel.locator('.attachment-name'),
    details: panel.locator('.attachment-meta'),
  };
}

function widths(element: Locator) {
  return element.evaluate((el) => ({ scroll: el.scrollWidth, client: el.clientWidth }));
}

async function expectRowInsidePanel(panel: Page, remove: Locator) {
  const page = await widths(panel.locator('html'));
  expect(page.client).toBe(WIDTH);
  expect(page.scroll).toBeLessThanOrEqual(page.client);
  const right = await remove.evaluate((el) => el.getBoundingClientRect().right);
  expect(right).toBeLessThanOrEqual(WIDTH);
}

test('an attached file shows its whole name at 320 px', async ({ context, extensionId, llm }) => {
  const { panel, remove, name } = await attachFile(context, extensionId, llm, 'notes.md');

  await expectRowInsidePanel(panel, remove);
  const shown = await widths(name);
  expect(shown.client).toBeGreaterThan(0);
  expect(shown.scroll).toBeLessThanOrEqual(shown.client);
});

test('a long file name is cut and leaves room for the details at 320 px', async ({
  context,
  extensionId,
  llm,
}) => {
  const longName = `${'quarterly-planning-notes-'.repeat(3).slice(0, 57)}.md`;
  expect(longName).toHaveLength(60);
  const { panel, remove, name, details } = await attachFile(context, extensionId, llm, longName);

  await expectRowInsidePanel(panel, remove);
  const shown = await widths(name);
  expect(shown.client).toBeGreaterThan(0);
  expect(shown.scroll).toBeGreaterThan(shown.client);
  await expect(name).toHaveCSS('text-overflow', 'ellipsis');
  const { width } = await details.evaluate((el) => el.getBoundingClientRect());
  expect(width).toBeGreaterThanOrEqual(64);
});

/** The details start with the warning, and nothing of it is cut. */
async function expectWarningWhole(details: Locator, text: string) {
  await expect(details).toHaveText(new RegExp(`^${text} · `));
  const warning = details.getByText(text, { exact: true });
  const right = (element: Locator) => element.evaluate((el) => el.getBoundingClientRect().right);
  expect(await right(warning)).toBeLessThanOrEqual(await right(details));
  const shown = await widths(warning);
  expect(shown.scroll).toBeLessThanOrEqual(shown.client);
}

test('a file that was cut says so in full beside a long name at 320 px', async ({
  context,
  extensionId,
  llm,
}) => {
  const longName = `${'quarterly-planning-notes-'.repeat(3).slice(0, 56)}.txt`;
  expect(longName).toHaveLength(60);
  const { panel, remove, name, details } = await attachFile(context, extensionId, llm, longName, {
    buffer: Buffer.from('word '.repeat(1000)),
    contextBudget: 1000,
  });

  await expectRowInsidePanel(panel, remove);
  await expectWarningWhole(details, 'Cut to fit');
  expect((await widths(name)).client).toBeGreaterThan(0);
});

test("an image that won't be sent says so in full beside a long name at 320 px", async ({
  context,
  extensionId,
  llm,
}) => {
  const longName = `${'quarterly-planning-photo-'.repeat(3).slice(0, 56)}.png`;
  expect(longName).toHaveLength(60);
  const { panel, remove, name, details } = await attachFile(context, extensionId, llm, longName, {
    mimeType: 'image/png',
    buffer: png,
  });

  await expectRowInsidePanel(panel, remove);
  await expectWarningWhole(details, "Won't be sent");
  expect((await widths(name)).client).toBeGreaterThan(0);
});

// The files waiting above the composer, at Chrome's narrowest side panel width.
import type { BrowserContext, Locator, Page } from '@playwright/test';
import type { MockLlmServer } from '../mock-llm/server.ts';
import { setUpAgent } from './agent-helpers.ts';
import { expect, test } from './fixtures.ts';

const WIDTH = 320;

/** The panel in Chat, 320 px wide, with a small text file attached. */
async function attachFile(
  context: BrowserContext,
  extensionId: string,
  llm: MockLlmServer,
  name: string,
) {
  llm.setPage('/page', '<!doctype html><title>Page</title><h1>Page</h1>');
  const { panel } = await setUpAgent(context, extensionId, llm, { path: '/page', mode: 'chat' });
  await panel.setViewportSize({ width: WIDTH, height: 720 });
  await panel
    .getByLabel('Files to attach')
    .setInputFiles([{ name, mimeType: 'text/plain', buffer: Buffer.from('# Notes') }]);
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

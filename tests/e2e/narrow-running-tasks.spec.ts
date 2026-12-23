// The list of tasks running in other tabs, at Chrome's narrowest side panel
// width. A long title is cut; the status and Show stay whole.
import { readFileSync } from 'node:fs';
import type { BrowserContext, Page } from '@playwright/test';
import type { MockLlmServer } from '../mock-llm/server.ts';
import { setUpAgent } from './agent-helpers.ts';
import { expect, test } from './fixtures.ts';

const form = readFileSync(new URL('../fixtures/form.html', import.meta.url), 'utf8');

// Shortcut names stop at 32 characters, which makes this the longest title.
const LONGEST_NAME = 'summarize-the-morning-news-sites';

/**
 * A 320 px panel that lists one task: the shortcut `name`, running in a tab of
 * its own. The task waits for an approval, so it stays in the list.
 */
async function openPanelBesideTask(
  context: BrowserContext,
  extensionId: string,
  llm: MockLlmServer,
  name: string,
): Promise<Page> {
  llm.setPage('/form', form);
  llm.setPage('/page', '<!doctype html><title>Page</title><h1>Page</h1>');
  const { panel } = await setUpAgent(context, extensionId, llm, { path: '/page' });
  await panel.setViewportSize({ width: 320, height: 640 });

  const options = await context.newPage();
  await options.goto(`chrome-extension://${extensionId}/options.html`);
  const group = options.getByRole('group', { name: 'New shortcut' });
  await group.getByLabel('Name').fill(name);
  await group.getByLabel('Prompt').fill('Save the order.');
  await group.getByLabel('Start page (optional)').fill(`${llm.url}/form`);
  await group.getByRole('button', { name: 'Add shortcut' }).click();
  llm.enqueue(
    { toolCalls: [{ name: 'read_page', arguments: {} }] },
    { toolCalls: [{ name: 'click', arguments: { ref: 'e5' } }] },
  );
  await options
    .getByRole('group', { name: `Shortcut /${name}` })
    .getByRole('button', { name: 'Run now' })
    .click();

  await panel.bringToFront();
  await expect(panel.getByRole('region', { name: 'Other tasks' })).toContainText('needs you');
  return panel;
}

/** The task's row, after checking that the page does not scroll sideways. */
async function rowInsidePanel(panel: Page, title: string) {
  const page = await panel.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
  }));
  expect(page.clientWidth).toBe(320);
  expect(page.scrollWidth).toBeLessThanOrEqual(page.clientWidth);

  const row = panel.getByRole('region', { name: 'Other tasks' }).getByRole('listitem');
  await expect(row.getByText('needs you')).toBeInViewport({ ratio: 1 });
  const showButton = row.getByRole('button', { name: `Show ${title}` });
  await expect(showButton).toBeInViewport({ ratio: 1 });
  const show = await showButton.boundingBox();
  if (!show) throw new Error('Show is not on the page');
  expect(show.x + show.width).toBeLessThanOrEqual(320);

  const titleText = row.locator('.task-title');
  await expect(titleText).toHaveText(title);
  const { shown, full } = await titleText.evaluate((el) => ({
    shown: el.clientWidth,
    full: el.scrollWidth,
  }));
  return { titleText, shown, full };
}

test('the longest task title is cut, and its status and Show stay in the panel', async ({
  context,
  extensionId,
  llm,
}) => {
  const panel = await openPanelBesideTask(context, extensionId, llm, LONGEST_NAME);
  const { titleText, shown, full } = await rowInsidePanel(panel, `Eves /${LONGEST_NAME}`);
  expect(shown).toBeGreaterThan(0);
  expect(full).toBeGreaterThan(shown);
  await expect(titleText).toHaveCSS('text-overflow', 'ellipsis');
});

test('a short task title is shown whole', async ({ context, extensionId, llm }) => {
  const panel = await openPanelBesideTask(context, extensionId, llm, 'news');
  const { shown, full } = await rowInsidePanel(panel, 'Eves /news');
  expect(shown).toBeGreaterThan(0);
  expect(full).toBeLessThanOrEqual(shown);
});

// Each tab has its own conversation. Playwright cannot click the toolbar
// icon, so these tests open the panel page the way Chrome does for a tab:
// sidepanel.html?tab=<id>.
import type { BrowserContext, Page } from '@playwright/test';
import { chatBodies, send } from './agent-helpers.ts';
import { expect, test } from './fixtures.ts';

async function tabIdOf(helper: Page, url: string): Promise<number> {
  const id = await helper.evaluate(async (u) => {
    const [tab] = await chrome.tabs.query({ url: u });
    return tab?.id;
  }, url);
  if (id === undefined) throw new Error(`No tab at ${url}`);
  return id;
}

async function openPanel(context: BrowserContext, extensionId: string, tabId: number) {
  const panel = await context.newPage();
  await panel.goto(`chrome-extension://${extensionId}/sidepanel.html?tab=${String(tabId)}`);
  return panel;
}

test('each tab keeps its own conversation, and browse tasks start in it', async ({
  context,
  extensionId,
  llm,
}) => {
  llm.setPage('/a', '<!doctype html><title>Page A</title><h1>A</h1>');
  llm.setPage('/b', '<!doctype html><title>Page B</title><h1>B</h1>');
  const a = await context.newPage();
  await a.goto(`${llm.url}/a`);
  const b = await context.newPage();
  await b.goto(`${llm.url}/b`);

  const helper = await context.newPage();
  await helper.goto(`chrome-extension://${extensionId}/options.html`);
  await helper.evaluate(async (url) => {
    await chrome.storage.local.set({
      settings: { server: { baseUrl: url, apiKey: '', model: 'mock-text' } },
    });
  }, llm.url);
  const tabA = await tabIdOf(helper, `${llm.url}/a`);
  const tabB = await tabIdOf(helper, `${llm.url}/b`);

  // A conversation on tab A.
  const panelA = await openPanel(context, extensionId, tabA);
  llm.enqueue({ content: 'Answer for A' });
  await send(panelA, 'Question on A');
  await expect(panelA.getByText('Answer for A')).toBeVisible();
  await panelA.close();

  // Tab B has none of it.
  const panelB = await openPanel(context, extensionId, tabB);
  await expect(panelB.getByText('Summarize this page')).toBeVisible();
  await expect(panelB.getByText('Question on A')).toBeHidden();
  llm.enqueue({ content: 'Answer for B' });
  await send(panelB, 'Question on B');
  await expect(panelB.getByText('Answer for B')).toBeVisible();
  await panelB.close();

  // Back on A, its conversation is where it was.
  const again = await openPanel(context, extensionId, tabA);
  await expect(again.getByText('Answer for A')).toBeVisible();
  await expect(again.getByText('Question on B')).toBeHidden();

  // "Ask about this page" reads the panel's tab, though B was used last.
  await b.bringToFront();
  llm.enqueue({ content: 'Summary of A' });
  await again.getByRole('button', { name: 'Ask about this page' }).click();
  await send(again, 'What is this?');
  await expect(again.getByText('Summary of A')).toBeVisible();
  expect(JSON.stringify(chatBodies(llm).at(-1))).toContain('Page A');

  // A browse task starts on the panel's tab, and tabs it opens join A's session.
  await again.getByRole('radio', { name: 'Browse' }).click();
  llm.enqueue(
    { toolCalls: [{ name: 'tabs_create', arguments: { url: `${llm.url}/b?new` } }] },
    { content: 'Opened it.' },
  );
  await send(again, 'Open another page');
  await expect(again.getByText('Opened it.')).toBeVisible();
  expect(JSON.stringify(chatBodies(llm).at(-2))).toContain(`Starting tab ${String(tabA)}`);
  const opened = await tabIdOf(helper, `${llm.url}/b?new`);
  const onOpened = await openPanel(context, extensionId, opened);
  await expect(onOpened.getByText('Opened it.')).toBeVisible();
  await expect(onOpened.getByText('Question on A')).toBeVisible();

  // Closing tab A drops its session; the conversation stays in the history.
  await a.close();
  await expect
    .poll(() =>
      helper.evaluate(async (id) => {
        const all = await chrome.storage.session.get(null);
        return Object.keys(all).filter((k) => k.endsWith(`:${String(id)}`) || k === 'tabOwners');
      }, tabA),
    )
    .toEqual(['tabOwners']);
  const history = await helper.evaluate(() => chrome.storage.local.get('history'));
  expect(JSON.stringify(history)).toContain('Question on A');
});

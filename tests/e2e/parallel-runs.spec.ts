// Two tasks in two tabs at once: each in its own group, stopped on its own.
import { readFileSync } from 'node:fs';
import type { BrowserContext, Page } from '@playwright/test';
import type { MockLlmServer } from '../mock-llm/server.ts';
import { send } from './agent-helpers.ts';
import { expect, test } from './fixtures.ts';

const form = readFileSync(new URL('../fixtures/form.html', import.meta.url), 'utf8');

async function setUp(
  context: BrowserContext,
  extensionId: string,
  llm: MockLlmServer,
  agent: Record<string, unknown> = {},
) {
  llm.setPage('/form', form);
  llm.setPage('/other', '<!doctype html><title>Other</title><h1>Something else</h1>');
  const siteA = await context.newPage();
  await siteA.goto(`${llm.url}/form`);
  const siteB = await context.newPage();
  await siteB.goto(`${llm.url}/other`);
  const helper = await context.newPage();
  await helper.goto(`chrome-extension://${extensionId}/options.html`);
  await helper.evaluate(
    async ([url, a]) => {
      await chrome.storage.local.set({
        settings: {
          server: { baseUrl: url, apiKey: '', model: 'mock-text' },
          mode: 'browse',
          agent: a,
        },
      });
    },
    [llm.url, agent] as const,
  );
  const ids = await helper.evaluate(async (base) => {
    const [a] = await chrome.tabs.query({ url: `${base}/form` });
    const [b] = await chrome.tabs.query({ url: `${base}/other` });
    return { a: a?.id ?? -1, b: b?.id ?? -1 };
  }, llm.url);
  const open = async (tabId: number) => {
    const panel = await context.newPage();
    await panel.goto(`chrome-extension://${extensionId}/sidepanel.html?tab=${String(tabId)}`);
    await expect(panel.getByRole('radio', { name: 'Browse' })).toHaveAttribute(
      'aria-checked',
      'true',
    );
    return panel;
  };
  return { siteA, helper, panelA: await open(ids.a), panelB: await open(ids.b) };
}

async function groups(helper: Page) {
  return helper.evaluate(async () =>
    (await chrome.tabGroups.query({})).map((g) => ({ title: g.title, color: g.color })),
  );
}

test('two tasks run in two tabs, and Stop on a page stops only its task', async ({
  context,
  extensionId,
  llm,
}) => {
  const { siteA, helper, panelA, panelB } = await setUp(context, extensionId, llm);
  llm.enqueue(
    { when: 'Task alpha', toolCalls: [{ name: 'read_page', arguments: {} }] },
    { when: 'Task alpha', content: 'alpha '.repeat(300), chunkDelayMs: 40 },
    { when: 'Task beta', toolCalls: [{ name: 'read_page', arguments: {} }] },
    { when: 'Task beta', content: `${'beta '.repeat(40)}finished`, chunkDelayMs: 40 },
  );
  await send(panelA, 'Task alpha');
  await expect(panelA.getByText('Read the page')).toBeVisible();
  await send(panelB, 'Task beta');
  await expect(panelB.getByText('Read the page')).toBeVisible();

  // Each panel lists the other tab's task, with a way to go there.
  const others = panelB.getByRole('region', { name: 'Other tasks' });
  await expect(others.getByText('Task alpha')).toBeVisible();
  await expect(others.getByRole('button', { name: 'Show Task alpha' })).toBeVisible();
  await expect(panelA.getByRole('region', { name: 'Other tasks' })).toContainText('Task beta');

  // Two groups, named after their requests, in different colours.
  const running = await groups(helper);
  expect(running.map((g) => g.title).sort()).toEqual(['Task alpha', 'Task beta']);
  expect(new Set(running.map((g) => g.color)).size).toBe(2);

  // Stop on tab A's page stops task alpha; beta carries on to the end.
  await siteA.locator('#__eves-indicator').getByRole('button', { name: 'Stop' }).click();
  await expect(panelB.getByText(/beta finished/)).toBeVisible();
  await expect(panelA.getByText(/alpha alpha/)).toBeVisible();
  await expect
    .poll(async () => (await groups(helper)).map((g) => g.title).sort())
    .toEqual(['Task alpha · stopped', 'Task beta · done']);
  await expect(panelB.getByRole('region', { name: 'Other tasks' })).toHaveCount(0);
});

test('a task past the limit is refused', async ({ context, extensionId, llm }) => {
  const { panelA, panelB } = await setUp(context, extensionId, llm, { maxRuns: 1 });
  llm.enqueue(
    { when: 'Task alpha', toolCalls: [{ name: 'read_page', arguments: {} }] },
    { when: 'Task alpha', content: `${'alpha '.repeat(60)}over`, chunkDelayMs: 30 },
  );
  await send(panelA, 'Task alpha');
  await expect(panelA.getByText('Read the page')).toBeVisible();
  await send(panelB, 'Task beta');
  await expect(panelB.getByRole('alert')).toContainText('already running 1 task');
  await expect(panelA.getByText(/alpha over/)).toBeVisible();
});

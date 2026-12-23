// The conversation follows the steps of a task, so a prompt that waits for an
// answer is on screen, unless the person has scrolled up.
import { readFileSync } from 'node:fs';
import type { BrowserContext, Page } from '@playwright/test';
import type { MockLlmServer, MockReply } from '../mock-llm/server.ts';
import { openHistory, send, setUpAgent } from './agent-helpers.ts';
import { expect, test } from './fixtures.ts';

const form = readFileSync(new URL('../fixtures/form.html', import.meta.url), 'utf8');

const READ: MockReply = { toolCalls: [{ name: 'read_page', arguments: {} }] };
const CLICK: MockReply = { toolCalls: [{ name: 'click', arguments: { ref: 'e5' } }] };
/** Fails, with a reason that takes several lines. */
const BLOCKED: MockReply = {
  toolCalls: [{ name: 'navigate', arguments: { url: 'https://www.chase.com/' } }],
};
const PLAN: MockReply = {
  toolCalls: [
    {
      name: 'propose_plan',
      arguments: {
        steps: ['Open the order', 'Fill in the address', 'Pick a delivery day', 'Save the order'],
        sites: ['127.0.0.1'],
      },
    },
  ],
};

const times = (n: number, reply: MockReply) => Array.from({ length: n }, () => reply);

async function openPanel(
  context: BrowserContext,
  extensionId: string,
  llm: MockLlmServer,
  permissions: Record<string, unknown> = {},
): Promise<Page> {
  llm.setPage('/form', form);
  const { panel } = await setUpAgent(context, extensionId, llm, {
    path: '/form',
    permissions,
    agent: { maxSteps: 60 },
  });
  await panel.setViewportSize({ width: 360, height: 720 });
  await panel.bringToFront();
  return panel;
}

const messages = (panel: Page) => panel.locator('.messages');
const rows = (panel: Page) => panel.getByRole('list', { name: 'Steps' }).getByRole('button');
const actionPrompt = (panel: Page) =>
  panel.getByRole('alertdialog', { name: 'Approve this action?' });
const scrollTop = (panel: Page) => messages(panel).evaluate((el) => el.scrollTop);
const pageScrollTop = (panel: Page) => panel.evaluate(() => document.scrollingElement?.scrollTop);

for (const { after, replies } of [
  { after: '16 steps', replies: [...times(16, READ), CLICK] },
  { after: '4 failed steps', replies: [READ, ...times(4, BLOCKED), CLICK] },
]) {
  test(`the prompt for an action is in view after ${after}`, async ({
    context,
    extensionId,
    llm,
  }) => {
    const panel = await openPanel(context, extensionId, llm);
    llm.enqueue(...replies);
    await send(panel, 'Save the order.');

    await expect(actionPrompt(panel)).toBeVisible();
    await expect(actionPrompt(panel)).toBeInViewport({ ratio: 1 });
    expect(await pageScrollTop(panel)).toBe(0);
  });
}

test('the prompt for a plan is in view after 16 steps', async ({ context, extensionId, llm }) => {
  const panel = await openPanel(context, extensionId, llm, { requirePlan: true });
  llm.enqueue(...times(16, READ), PLAN);
  await send(panel, 'Save the order.');

  const prompt = panel.getByRole('alertdialog', { name: 'Approve this plan?' });
  await expect(prompt).toBeVisible();
  await expect(prompt).toBeInViewport({ ratio: 1 });
  expect(await pageScrollTop(panel)).toBe(0);
});

for (const { how, wheel } of [
  { how: 'one notch of the wheel', wheel: -100 },
  { how: 'to the start', wheel: -5000 },
]) {
  test(`someone who scrolled up ${how} is not moved by steps or a prompt`, async ({
    context,
    extensionId,
    llm,
  }) => {
    const panel = await openPanel(context, extensionId, llm);
    // The slow step leaves the time to scroll.
    llm.enqueue(...times(20, READ), { ...READ, chunkDelayMs: 700 }, READ, READ, CLICK);
    await send(panel, 'Save the order.');
    await expect(rows(panel)).toHaveCount(20);
    const end = await scrollTop(panel);
    expect(end).toBeGreaterThan(100);

    await messages(panel).hover();
    await panel.mouse.wheel(0, wheel);
    const target = Math.max(0, end + wheel);
    await expect.poll(() => scrollTop(panel)).toBe(target);
    await expect(rows(panel)).toHaveCount(20);

    await expect(actionPrompt(panel)).toBeVisible();
    await expect(rows(panel)).toHaveCount(24);
    expect(await scrollTop(panel)).toBe(target);
    expect(await pageScrollTop(panel)).toBe(0);

    // Back at the end, the list follows again.
    await panel.mouse.wheel(0, 5000);
    await expect(actionPrompt(panel)).toBeInViewport({ ratio: 1 });
    llm.enqueue(...times(6, READ), CLICK);
    await actionPrompt(panel).getByRole('button', { name: 'Allow once' }).click();
    await expect(rows(panel)).toHaveCount(31);
    await expect(actionPrompt(panel)).toBeInViewport({ ratio: 1 });
  });
}

test('someone who opened the details of a step is not moved away from them', async ({
  context,
  extensionId,
  llm,
}) => {
  const panel = await openPanel(context, extensionId, llm);
  llm.enqueue(...times(20, READ), { ...READ, chunkDelayMs: 700 }, READ, READ, CLICK);
  await send(panel, 'Save the order.');
  await expect(rows(panel)).toHaveCount(20);
  // Each opened step adds a line or more below the ones above it.
  for (const n of [10, 11, 12, 13]) await rows(panel).nth(n).click();
  const before = await scrollTop(panel);
  await expect(rows(panel)).toHaveCount(20);

  await expect(actionPrompt(panel)).toBeVisible();
  expect(await scrollTop(panel)).toBe(before);
});

test('a panel opened while a prompt waits shows the prompt', async ({
  context,
  extensionId,
  llm,
}) => {
  const panel = await openPanel(context, extensionId, llm);
  llm.enqueue(...times(16, READ), CLICK);
  await send(panel, 'Save the order.');
  await expect(actionPrompt(panel)).toBeVisible();

  await panel.reload();
  await expect(actionPrompt(panel)).toBeInViewport({ ratio: 1 });
});

test('a prompt stays in view when tasks in other tabs start', async ({
  context,
  extensionId,
  llm,
}) => {
  const panel = await openPanel(context, extensionId, llm);
  llm.enqueue(...times(16, READ), CLICK);
  await send(panel, 'Save the order.');
  await expect(actionPrompt(panel)).toBeInViewport({ ratio: 1 });

  await panel.evaluate(async () => {
    const task = (n: number) => ({
      id: `other-${String(n)}`,
      title: `Other task ${String(n)}`,
      tabId: 9000 + n,
      status: 'working',
      sessionKey: `other-${String(n)}`,
      startedAt: n,
    });
    const { runningTasks } = await chrome.storage.session.get<{
      runningTasks?: Record<string, unknown>;
    }>('runningTasks');
    await chrome.storage.session.set({
      runningTasks: { ...runningTasks, a: task(1), b: task(2), c: task(3) },
    });
  });
  await expect(panel.getByRole('button', { name: 'Show Other task 3' })).toBeVisible();
  await expect(actionPrompt(panel)).toBeInViewport({ ratio: 1 });
});

test('a finished conversation opens from the history at its start', async ({
  context,
  extensionId,
  llm,
}) => {
  const panel = await openPanel(context, extensionId, llm);
  llm.enqueue(...times(25, READ), { content: 'Nothing to save.' });
  await send(panel, 'Save the order.');
  await expect(panel.getByText('Nothing to save.')).toBeInViewport();

  await panel.getByRole('button', { name: 'New chat' }).click();
  await expect(rows(panel)).toHaveCount(0);
  const history = await openHistory(panel);
  await history.getByRole('button', { name: /^Save the order/ }).click();
  await expect(rows(panel)).toHaveCount(25);
  await expect(panel.locator('.message.user')).toBeInViewport({ ratio: 1 });
  expect(await scrollTop(panel)).toBe(0);
});

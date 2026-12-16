import { readFileSync } from 'node:fs';
import type { BrowserContext, Page } from '@playwright/test';
import type { MockLlmServer } from '../mock-llm/server.ts';
import { expect, test } from './fixtures.ts';

const shop = readFileSync(new URL('../fixtures/shop.html', import.meta.url), 'utf8');

async function setUp(
  context: BrowserContext,
  extensionId: string,
  llm: MockLlmServer,
  model: string,
) {
  llm.setPage('/shop', shop);
  llm.setPage(
    '/about',
    '<!doctype html><title>About</title><main><h1>About us</h1><p>Founded by otters in 1998.</p></main>',
  );
  const site = await context.newPage();
  await site.goto(`${llm.url}/shop`);

  const panel = await context.newPage();
  await panel.goto(`chrome-extension://${extensionId}/options.html`);
  await panel.evaluate(
    async ([url, m]) => {
      await chrome.storage.local.set({
        settings: { server: { baseUrl: url, apiKey: '', model: m }, mode: 'browse' },
      });
    },
    [llm.url, model] as const,
  );
  await panel.goto(`chrome-extension://${extensionId}/sidepanel.html`);
  await expect(panel.getByRole('radio', { name: 'Browse' })).toHaveAttribute(
    'aria-checked',
    'true',
  );
  return { site, panel };
}

async function send(panel: Page, text: string) {
  await panel.getByRole('textbox', { name: 'Message' }).fill(text);
  await panel.keyboard.press('Enter');
}

function chatBodies(llm: MockLlmServer) {
  return llm.requests
    .filter((r) => r.path === '/v1/chat/completions')
    .map(
      (r) =>
        r.body as {
          messages: { role: string; content: unknown }[];
          tools?: { function: { name: string } }[];
        },
    );
}

test('reads the page, finds an element, navigates and answers', async ({
  context,
  extensionId,
  llm,
}) => {
  const { site, panel } = await setUp(context, extensionId, llm, 'mock-text');

  llm.enqueue(
    { content: 'Looking at the page.', toolCalls: [{ name: 'read_page', arguments: {} }] },
    { toolCalls: [{ name: 'find', arguments: { query: 'about' } }] },
    { toolCalls: [{ name: 'navigate', arguments: { url: `${llm.url}/about` } }] },
    { toolCalls: [{ name: 'get_page_text', arguments: {} }] },
    { content: 'The shop was founded by otters in **1998**.' },
  );
  await send(panel, 'When was this shop founded?');

  await expect(panel.getByText('The shop was founded by otters in')).toBeVisible();
  const steps = panel.getByRole('list', { name: 'Steps' });
  await expect(steps.getByText('Looking at the page.')).toBeVisible();
  await expect(steps.getByText('Read the page')).toBeVisible();
  await expect(steps.getByText('Find “about”')).toBeVisible();
  await expect(steps.getByText(`Go to ${llm.url}/about`)).toBeVisible();
  await expect(steps.locator('.step.error')).toHaveCount(0);

  const bodies = chatBodies(llm);
  // A text-only model is not offered the screenshot tools.
  const toolNames = bodies[0]?.tools?.map((t) => t.function.name) ?? [];
  expect(toolNames).toContain('read_page');
  expect(toolNames).not.toContain('screenshot');
  expect(JSON.stringify(bodies[1]?.messages.at(-1))).toContain(
    'button \\"Add smooth river rock to cart\\"',
  );
  expect(JSON.stringify(bodies[2]?.messages.at(-1))).toContain('link \\"About us\\" href=/about');
  expect(JSON.stringify(bodies[4]?.messages.at(-1))).toContain('Founded by otters in 1998.');

  // The agent worked in the user's tab, now in a group named after the
  // request, which says how the run went.
  await expect(site).toHaveURL(`${llm.url}/about`);
  const group = await panel.evaluate(async () => {
    const [tab] = await chrome.tabs.query({ title: 'About' });
    return tab && tab.groupId !== -1 ? (await chrome.tabGroups.get(tab.groupId)).title : null;
  });
  expect(group).toBe('When was this shop founded · done');
});

test('sends screenshots to models that accept images', async ({ context, extensionId, llm }) => {
  const { panel } = await setUp(context, extensionId, llm, 'mock-vision');
  llm.enqueue({ toolCalls: [{ name: 'screenshot', arguments: {} }] }, { content: 'I see a shop.' });
  await send(panel, 'What does the page look like?');
  await expect(panel.getByText('I see a shop.')).toBeVisible();

  const bodies = chatBodies(llm);
  expect(bodies[0]?.tools?.map((t) => t.function.name)).toContain('screenshot');
  const last = JSON.stringify(bodies[1]?.messages.at(-1));
  expect(last).toContain('data:image/jpeg;base64,');
});

test('keeps running when the panel closes, and shows the result when it reopens', async ({
  context,
  extensionId,
  llm,
}) => {
  const { panel } = await setUp(context, extensionId, llm, 'mock-text');
  llm.enqueue(
    { toolCalls: [{ name: 'read_page', arguments: {} }], chunkDelayMs: 100 },
    { content: 'Finished while you were away.', chunkDelayMs: 100 },
  );
  await send(panel, 'Take your time.');
  await expect(panel.getByText('Read the page')).toBeVisible();
  await panel.close();

  await expect.poll(() => chatBodies(llm).length, { timeout: 15_000 }).toBe(2);
  const reopened = await context.newPage();
  await reopened.goto(`chrome-extension://${extensionId}/sidepanel.html`);
  await expect(reopened.getByText('Finished while you were away.')).toBeVisible();
  await expect(reopened.getByText('Read the page')).toBeVisible();
});

test('falls back to tools described in the prompt', async ({ context, extensionId, llm }) => {
  llm.setModels([{ id: 'no-tools', capabilities: ['completion'] }]);
  const { panel } = await setUp(context, extensionId, llm, 'no-tools');
  llm.enqueue(
    { content: '<tool_call>{"name": "find", "arguments": {"query": "sort"}}</tool_call>' },
    { content: 'You can sort by price or rating.' },
  );
  await send(panel, 'How can I sort?');
  await expect(panel.getByText('You can sort by price or rating.')).toBeVisible();

  const bodies = chatBodies(llm);
  expect(bodies[0]?.tools).toBeUndefined();
  expect(JSON.stringify(bodies[1]?.messages.at(-1))).toContain('combobox \\"Sort by\\"');
});

test('refuses to read a site the user blocked', async ({ context, extensionId, llm }) => {
  const { panel } = await setUp(context, extensionId, llm, 'mock-text');
  await panel.evaluate(async () => {
    const { settings } = await chrome.storage.local.get<{ settings: Record<string, unknown> }>(
      'settings',
    );
    await chrome.storage.local.set({
      settings: { ...settings, permissions: { sites: { '127.0.0.1': 'block' } } },
    });
  });
  llm.enqueue(
    { toolCalls: [{ name: 'read_page', arguments: {} }] },
    { content: 'I cannot read it.' },
  );
  await send(panel, 'Read this page.');
  await expect(panel.getByText('I cannot read it.')).toBeVisible();
  await expect(panel.locator('.step.error')).toHaveCount(1);
  expect(JSON.stringify(chatBodies(llm)[1]?.messages.at(-1))).toContain('Not allowed on 127.0.0.1');
});

test('shows a plan for approval and passes the answer to the model', async ({
  context,
  extensionId,
  llm,
}) => {
  const { panel } = await setUp(context, extensionId, llm, 'mock-text');
  await panel.evaluate(async () => {
    const { settings } = await chrome.storage.local.get<{ settings: Record<string, unknown> }>(
      'settings',
    );
    await chrome.storage.local.set({
      settings: { ...settings, permissions: { requirePlan: true } },
    });
  });
  const plan = {
    steps: ['Search for rocks', 'Add the cheapest to the cart'],
    sites: ['127.0.0.1'],
  };
  llm.enqueue(
    { toolCalls: [{ name: 'propose_plan', arguments: plan }] },
    { toolCalls: [{ name: 'propose_plan', arguments: plan }] },
    { content: 'Plan approved, but there is nothing more to do.' },
  );
  await send(panel, 'Buy me a rock.');

  const dialog = panel.getByRole('alertdialog', { name: 'Approve this plan?' });
  await expect(dialog.getByText('Add the cheapest to the cart')).toBeVisible();
  await dialog.getByRole('button', { name: 'Reject' }).click();
  // The rejection shows as a failed step; the model then proposes again.
  await expect(panel.locator('.step.error')).toHaveCount(1);
  await expect(dialog).toBeVisible();
  await dialog.getByRole('button', { name: 'Approve plan' }).click();
  await expect(panel.getByText('Plan approved, but there is nothing more to do.')).toBeVisible();

  const bodies = chatBodies(llm);
  expect(bodies[0]?.tools?.[0]?.function.name).toBe('propose_plan');
  expect(JSON.stringify(bodies[1]?.messages.at(-1))).toContain('rejected the plan');
  expect(JSON.stringify(bodies[2]?.messages.at(-1))).toContain('approved the plan');
});

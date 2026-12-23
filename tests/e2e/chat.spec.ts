import type { BrowserContext, Page } from '@playwright/test';
import type { MockLlmServer } from '../mock-llm/server.ts';
import { expect, test } from './fixtures.ts';

async function openConfiguredPanel(
  context: BrowserContext,
  extensionId: string,
  llm: MockLlmServer,
) {
  const page = await context.newPage();
  await page.goto(`chrome-extension://${extensionId}/options.html`);
  await page.evaluate(async (url) => {
    await chrome.storage.local.set({
      settings: { server: { baseUrl: url, apiKey: '', model: 'mock-text' } },
    });
  }, llm.url);
  await page.goto(`chrome-extension://${extensionId}/sidepanel.html`);
  return page;
}

async function send(page: Page, text: string) {
  await page.getByRole('textbox', { name: 'Message' }).fill(text);
  await page.keyboard.press('Enter');
}

test('asks for settings when no server is configured', async ({ context, extensionId }) => {
  const page = await context.newPage();
  await page.goto(`chrome-extension://${extensionId}/sidepanel.html`);
  await expect(page.getByText('Connect a server')).toBeVisible();
  await expect(page.getByRole('textbox', { name: 'Message' })).toBeDisabled();
});

test('streams a reply with its thinking, then continues the conversation', async ({
  context,
  extensionId,
  llm,
}) => {
  const page = await openConfiguredPanel(context, extensionId, llm);
  await expect(page.getByRole('combobox', { name: 'Model' })).toHaveValue('mock-text');

  llm.enqueue({
    reasoning: 'The user greets me.',
    content: 'Hello! Here is a list:\n\n- **one**\n- two',
    chunkDelayMs: 5,
  });
  await send(page, 'Hi there');

  await expect(page.getByText('Hi there')).toBeVisible();
  await expect(page.getByRole('listitem').filter({ hasText: 'one' })).toBeVisible();
  await expect(page.getByRole('button', { name: /^Thinking · \d+ s$/ })).toBeVisible();
  await page.getByRole('button', { name: /^Thinking · \d+ s$/ }).click();
  await expect(page.getByText('The user greets me.')).toBeVisible();

  llm.enqueue({ content: 'Second answer' });
  await send(page, 'And again');
  await expect(page.getByText('Second answer')).toBeVisible();

  const last = llm.requests.filter((r) => r.path === '/v1/chat/completions').at(-1)?.body as {
    messages: { role: string; content: string }[];
  };
  expect(last.messages.map((m) => m.role)).toEqual(['system', 'user', 'assistant', 'user']);

  // The conversation survives reopening the panel.
  await page.reload();
  await expect(page.getByText('Second answer')).toBeVisible();
  await page.getByRole('button', { name: 'New chat' }).click();
  await expect(page.getByText('Second answer')).toBeHidden();
});

test('stops a reply and retries after an error', async ({ context, extensionId, llm }) => {
  const page = await openConfiguredPanel(context, extensionId, llm);

  llm.enqueue({ content: 'word '.repeat(200), chunkDelayMs: 20 });
  await send(page, 'Write a lot');
  await page.getByRole('button', { name: 'Stop' }).click();
  await expect(page.getByText('Stopped.')).toBeVisible();

  llm.enqueue({ error: { status: 500, body: 'model crashed' } });
  await send(page, 'Try this');
  await expect(page.getByRole('alert')).toContainText('model crashed');

  llm.enqueue({ content: 'Recovered' });
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByText('Recovered')).toBeVisible();
  await expect(page.getByRole('alert')).toBeHidden();
});

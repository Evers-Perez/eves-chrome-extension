// Phase 5 against the model in .env.local: a shortcut run unattended, and a
// recorded workflow replayed by the model.
import { readFileSync } from 'node:fs';
import type { Page } from '@playwright/test';
import { expect, test } from '../e2e/fixtures.ts';

const url = process.env.EVES_SERVER_URL ?? '';
const apiKey = process.env.EVES_API_KEY ?? '';
const model = process.env.EVES_MODEL ?? '';

test.skip(!url || !model, 'Set EVES_SERVER_URL and EVES_MODEL in .env.local');

const site = (name: string) =>
  readFileSync(new URL(`./sites/${name}.html`, import.meta.url), 'utf8');

async function configure(page: Page, siteOrigin: string, extra: Record<string, unknown> = {}) {
  await page.evaluate(
    async ([u, k, m, origin, more]) => {
      await chrome.storage.local.set({
        settings: {
          server: { baseUrl: u, apiKey: k, model: m },
          mode: 'browse',
          permissions: { sites: { [new URL(origin).hostname]: 'allow' } },
        },
        ...more,
      });
    },
    [url, apiKey, model, siteOrigin, extra] as const,
  );
}

test('runs a shortcut unattended and saves the answer', async ({ context, extensionId, llm }) => {
  llm.setPage('/', site('store'));
  llm.setPage('/contact', site('contact'));
  const options = await context.newPage();
  await options.goto(`chrome-extension://${extensionId}/options.html`);
  await configure(options, llm.url, {
    shortcuts: [
      {
        id: 'phone',
        name: 'support-phone',
        prompt: "What is this shop's support phone number?",
        mode: 'browse',
        startUrl: `${llm.url}/`,
        createdAt: 0,
      },
    ],
  });
  await options.evaluate(() =>
    chrome.runtime.sendMessage({ type: 'eves.runShortcut', id: 'phone' }),
  );
  const status = () =>
    options.evaluate(async () => {
      const { scheduleState } = await chrome.storage.local.get<{
        scheduleState?: Record<string, { lastStatus?: string; lastConversationId?: string }>;
      }>('scheduleState');
      return scheduleState?.phone;
    });
  await expect.poll(async () => (await status())?.lastStatus, { timeout: 150_000 }).toBe('done');
  const conversationId = (await status())?.lastConversationId ?? '';
  const turns = await options.evaluate(
    async (id) => JSON.stringify(await chrome.storage.local.get(`conversation:${id}`)),
    conversationId,
  );
  expect(turns).toMatch(/555[\s-]?0142/);
});

test('replays a recorded workflow with new values', async ({ context, extensionId, llm }) => {
  llm.setPage('/contact', site('contact'));
  const tab = await context.newPage();
  await tab.goto(`${llm.url}/contact`);
  const panel = await context.newPage();
  await panel.goto(`chrome-extension://${extensionId}/options.html`);
  await configure(panel, llm.url);
  await panel.goto(`chrome-extension://${extensionId}/sidepanel.html`);

  // Demonstrate the form once.
  await panel.getByRole('button', { name: 'Record a shortcut' }).click();
  await tab.bringToFront();
  await tab.getByLabel('Your name').click();
  await tab.keyboard.type('Grace Hopper');
  await tab.getByLabel('Email').click();
  await tab.keyboard.type('grace@example.com');
  await tab.getByLabel('Topic').focus();
  await tab.keyboard.press('O');
  await tab.getByLabel('Message').click();
  await tab.keyboard.type('Where is my order?');
  await tab.getByRole('button', { name: 'Send message' }).click();
  await expect(tab.locator('#result')).toContainText('Thanks, Grace Hopper');
  await panel.bringToFront();
  await panel.getByRole('button', { name: 'Stop recording' }).click();

  // Ask for the same workflow with different details, then run it.
  const draft = panel.getByRole('region', { name: 'Recorded workflow' });
  const prompt = draft.getByLabel('Steps for the model');
  const recorded = await prompt.inputValue();
  expect(recorded).toContain('Type "Grace Hopper" into the field "Your name".');
  await prompt.fill(
    recorded
      .replace('Grace Hopper', 'Alan Turing')
      .replace('grace@example.com', 'alan@example.com')
      .replace('Where is my order?', 'Do you sell slate?'),
  );
  await draft.getByRole('button', { name: 'Run it now' }).click();

  // Approve what the agent asks (sending the form is a risky action).
  const reply = panel.locator('.message.assistant').last();
  const approving = { on: true };
  const approver = (async () => {
    while (approving.on) {
      const allow = panel.getByRole('alertdialog').getByRole('button', { name: 'Allow once' });
      if (await allow.count())
        await allow
          .first()
          .click()
          .catch(() => undefined);
      await new Promise((r) => setTimeout(r, 300));
    }
  })();
  await expect(reply).toHaveAttribute('aria-busy', 'false', { timeout: 170_000 });
  approving.on = false;
  await approver;

  const results = await Promise.all(
    context
      .pages()
      .filter((p) => p.url() === `${llm.url}/contact`)
      .map((p) => p.locator('#result').textContent()),
  );
  expect(results.join('\n')).toMatch(
    /Thanks, Alan Turing\. Topic: Orders\. Email: alan@example\.com\. Message: Do you sell slate\?/,
  );
});

import { readFileSync } from 'node:fs';
import type { BrowserContext, Page } from '@playwright/test';
import type { MockLlmServer } from '../mock-llm/server.ts';
import { expect, test } from './fixtures.ts';
import { toolResults } from './agent-helpers.ts';

const form = readFileSync(new URL('../fixtures/form.html', import.meta.url), 'utf8');

async function openOptions(
  context: BrowserContext,
  extensionId: string,
  llm: MockLlmServer,
  model = 'mock-text',
): Promise<Page> {
  const options = await context.newPage();
  await options.goto(`chrome-extension://${extensionId}/options.html`);
  await options.evaluate(
    async ([url, m]) => {
      await chrome.storage.local.set({
        settings: { server: { baseUrl: url, apiKey: '', model: m } },
      });
    },
    [llm.url, model] as const,
  );
  await options.reload();
  return options;
}

async function addShortcut(
  options: Page,
  fields: { name: string; prompt: string; mode?: string; startUrl?: string; schedule?: string },
) {
  const group = options.getByRole('group', { name: 'New shortcut' });
  await group.getByLabel('Name').fill(fields.name);
  if (fields.mode) await group.getByLabel('Mode').selectOption(fields.mode);
  await group.getByLabel('Prompt').fill(fields.prompt);
  if (fields.startUrl) await group.getByLabel('Start page (optional)').fill(fields.startUrl);
  if (fields.schedule) await group.getByLabel('Schedule').selectOption(fields.schedule);
  await group.getByRole('button', { name: 'Add shortcut' }).click();
  return options.getByRole('group', { name: `Shortcut /${fields.name}` });
}

const scheduleState = (page: Page) =>
  page.evaluate(async () => {
    const { scheduleState } = await chrome.storage.local.get<{
      scheduleState?: Record<string, { lastStatus?: string; lastConversationId?: string }>;
    }>('scheduleState');
    return Object.values(scheduleState ?? {})[0];
  });

test('a scheduled shortcut gets an alarm at its next run time', async ({
  context,
  extensionId,
  llm,
}) => {
  const options = await openOptions(context, extensionId, llm);
  const saved = await addShortcut(options, {
    name: 'morning-news',
    prompt: 'Summarize the news.',
    mode: 'chat',
    schedule: 'weekly',
  });
  await expect(saved).toContainText('Weekdays at 08:00. Not run yet.');

  const alarms = await options.evaluate(() => chrome.alarms.getAll());
  expect(alarms).toHaveLength(1);
  const when = new Date(alarms[0]?.scheduledTime ?? 0);
  expect([when.getHours(), when.getMinutes()]).toEqual([8, 0]);
  expect([1, 2, 3, 4, 5]).toContain(when.getDay());
  expect(when.getTime()).toBeGreaterThan(Date.now());

  await saved.getByLabel('Schedule').selectOption('off');
  await saved.getByRole('button', { name: 'Save', exact: true }).click();
  await expect.poll(() => options.evaluate(() => chrome.alarms.getAll())).toHaveLength(0);
});

test('run now: a chat shortcut runs unattended and lands in the history', async ({
  context,
  extensionId,
  llm,
}) => {
  const options = await openOptions(context, extensionId, llm);
  const saved = await addShortcut(options, {
    name: 'haiku',
    prompt: 'Write a haiku about rocks.',
    mode: 'chat',
  });
  llm.enqueue({ content: 'Grey stone in the stream' });
  await saved.getByRole('button', { name: 'Run now' }).click();
  await expect(saved).toContainText("You'll get a notification when it's done.");

  await expect.poll(async () => (await scheduleState(options))?.lastStatus).toBe('done');
  const notifications = await options.evaluate(() => chrome.notifications.getAll());
  expect(Object.keys(notifications).some((id) => id.startsWith('done|'))).toBe(true);

  // The notification opens the conversation in the panel page.
  const conversationId = (await scheduleState(options))?.lastConversationId ?? '';
  const panel = await context.newPage();
  await panel.goto(
    `chrome-extension://${extensionId}/sidepanel.html?conversation=${conversationId}`,
  );
  await expect(panel.getByText('Grey stone in the stream')).toBeVisible();
  await expect(panel.locator('.message.user .page-chip')).toHaveText('/haiku');
  await panel.getByRole('button', { name: 'History', exact: true }).click();
  await expect(panel.getByRole('region', { name: 'History' })).toContainText('scheduled');
});

test('run now: an unattended browse run asks for approval and can be answered', async ({
  context,
  extensionId,
  llm,
}) => {
  llm.setPage('/form', form);
  const options = await openOptions(context, extensionId, llm);
  const saved = await addShortcut(options, {
    name: 'save-order',
    prompt: 'Save the order.',
    startUrl: `${llm.url}/form`,
  });
  llm.enqueue(
    { toolCalls: [{ name: 'read_page', arguments: {} }] },
    { toolCalls: [{ name: 'click', arguments: { ref: 'e5' } }] },
    { content: 'Saved it.' },
  );
  await saved.getByRole('button', { name: 'Run now' }).click();

  // It works in a new background tab on the start page, and asks with a notification.
  await expect
    .poll(async () =>
      Object.keys(await options.evaluate(() => chrome.notifications.getAll())).some((id) =>
        id.startsWith('approval|'),
      ),
    )
    .toBe(true);
  const site = context.pages().find((p) => p.url() === `${llm.url}/form`);
  expect(site).toBeDefined();

  const conversationId = (await scheduleState(options))?.lastConversationId ?? '';
  const panel = await context.newPage();
  await panel.goto(
    `chrome-extension://${extensionId}/sidepanel.html?conversation=${conversationId}`,
  );
  const dialog = panel.getByRole('alertdialog', { name: 'Approve this action?' });
  await dialog.getByRole('button', { name: 'Allow once' }).click();
  await expect(panel.getByText('Saved it.')).toBeVisible();
  await expect(site?.locator('#out') ?? panel.locator('#none')).toHaveText(/^saved/);
  await expect.poll(async () => (await scheduleState(options))?.lastStatus).toBe('done');
  expect(toolResults(llm).at(-1)).toContain('Clicked [e5]');
  // The approval notification is gone once answered.
  const left = await options.evaluate(() => chrome.notifications.getAll());
  expect(Object.keys(left).some((id) => id.startsWith('approval|'))).toBe(false);
});

test('an unattended run works in background tabs, in its own collapsed group', async ({
  context,
  extensionId,
  llm,
}) => {
  llm.setPage('/form', form);
  llm.setPage('/about', '<!doctype html><title>About</title><h1>About us</h1>');
  const options = await openOptions(context, extensionId, llm);
  const saved = await addShortcut(options, {
    name: 'two-tabs',
    prompt: 'Look at two pages.',
    startUrl: `${llm.url}/form`,
  });
  llm.enqueue(
    { toolCalls: [{ name: 'tabs_create', arguments: { url: `${llm.url}/about` } }] },
    { toolCalls: [{ name: 'tabs_context', arguments: {} }] },
    { content: 'Both pages are open.' },
  );
  await saved.getByRole('button', { name: 'Run now' }).click();
  await expect.poll(async () => (await scheduleState(options))?.lastStatus).toBe('done');

  const state = await options.evaluate(async () => {
    const [active] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
    const groups = await chrome.tabGroups.query({});
    const grouped = await chrome.tabs.query({ groupId: groups[0]?.id ?? -2 });
    return {
      activeUrl: active?.url ?? '',
      groups: groups.map((g) => ({ title: g.title, collapsed: g.collapsed })),
      grouped: grouped.map((t) => new URL(t.url ?? '').pathname).sort(),
    };
  });
  // The user's tab (the settings page) stayed in front the whole time.
  expect(state.activeUrl).toContain('options.html');
  expect(state.groups).toEqual([{ title: 'Eves /two-tabs · done', collapsed: true }]);
  expect(state.grouped).toEqual(['/about', '/form']);
  expect(toolResults(llm).at(-1)).toContain('/about');
});

test('a screenshot in a background run gives the user their tab back', async ({
  context,
  extensionId,
  llm,
}) => {
  llm.setPage('/form', form);
  const options = await openOptions(context, extensionId, llm, 'mock-vision');
  const saved = await addShortcut(options, {
    name: 'look',
    prompt: 'Look at the form.',
    startUrl: `${llm.url}/form`,
  });
  llm.enqueue({ toolCalls: [{ name: 'screenshot', arguments: {} }] }, { content: 'It is a form.' });
  await saved.getByRole('button', { name: 'Run now' }).click();
  await expect.poll(async () => (await scheduleState(options))?.lastStatus).toBe('done');
  expect(toolResults(llm)[0]).toMatch(/Screenshot of the visible area/);
  const activeUrl = await options.evaluate(async () => {
    const [active] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
    return active?.url ?? '';
  });
  expect(activeUrl).toContain('options.html');
});

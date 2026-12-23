// A task keeps working in its tab while the user is on another one: no tab
// is brought to the front, approvals reach the user wherever they are, and
// the run's state shows on its tab group.
import { readFileSync } from 'node:fs';
import type { BrowserContext, Page } from '@playwright/test';
import type { MockLlmServer } from '../mock-llm/server.ts';
import { send, toolResults } from './agent-helpers.ts';
import { expect, test } from './fixtures.ts';

const form = readFileSync(new URL('../fixtures/form.html', import.meta.url), 'utf8');

async function setUp(
  context: BrowserContext,
  extensionId: string,
  llm: MockLlmServer,
  model: string,
) {
  llm.setPage('/form', form);
  llm.setPage('/other', '<!doctype html><title>Other</title><h1>Something else</h1>');
  const site = await context.newPage();
  await site.goto(`${llm.url}/form`);
  const other = await context.newPage();
  await other.goto(`${llm.url}/other`);
  const helper = await context.newPage();
  await helper.goto(`chrome-extension://${extensionId}/options.html`);
  await helper.evaluate(
    async ([url, m]) => {
      await chrome.storage.local.set({
        settings: { server: { baseUrl: url, apiKey: '', model: m }, mode: 'browse' },
      });
    },
    [llm.url, model] as const,
  );
  const ids = await helper.evaluate(async (base) => {
    const [form] = await chrome.tabs.query({ url: `${base}/form` });
    const [other] = await chrome.tabs.query({ url: `${base}/other` });
    return {
      form: form?.id ?? -1,
      other: other?.id ?? -1,
      sameWindow: form?.windowId === other?.windowId,
    };
  }, llm.url);
  // Both in one window, so the task's tab is really hidden behind the user's.
  expect(ids.sameWindow).toBe(true);
  const panel = await context.newPage();
  await panel.goto(`chrome-extension://${extensionId}/sidepanel.html?tab=${String(ids.form)}`);
  await expect(panel.getByRole('radio', { name: 'Browse' })).toHaveAttribute(
    'aria-checked',
    'true',
  );
  // The user moves to the other tab and records every tab switch from here on.
  await helper.evaluate(async (id) => {
    const tab = await chrome.tabs.update(id, { active: true });
    if (tab) await chrome.windows.update(tab.windowId, { focused: true });
    const w = window as unknown as { activated: number[] };
    w.activated = [];
    chrome.tabs.onActivated.addListener(({ tabId }) => w.activated.push(tabId));
  }, ids.other);
  return { site, panel, helper, ids };
}

async function browserState(helper: Page) {
  return helper.evaluate(async () => {
    const [active] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
    const groups = await chrome.tabGroups.query({});
    const notices = await chrome.notifications.getAll();
    return {
      active: active?.id,
      activated: (window as unknown as { activated: number[] }).activated,
      groups: groups.map((g) => g.title),
      notices: Object.keys(notices).map((id) => id.split('|')[0]),
    };
  });
}

test('a task works in its tab while the user stays on another one', async ({
  context,
  extensionId,
  llm,
}) => {
  const { panel, helper, ids } = await setUp(context, extensionId, llm, 'mock-vision');
  llm.enqueue(
    { toolCalls: [{ name: 'screenshot', arguments: {} }] },
    { toolCalls: [{ name: 'tabs_create', arguments: { url: `${llm.url}/other?second` } }] },
    { toolCalls: [{ name: 'screenshot', arguments: {} }] },
    { toolCalls: [{ name: 'switch_tab', arguments: { tabId: ids.form } }] },
    { toolCalls: [{ name: 'get_page_text', arguments: {} }] },
    { content: 'Looked at both tabs.' },
  );
  await send(panel, 'Look at this page and another one.');
  await expect(panel.getByText('Looked at both tabs.')).toBeVisible();
  await expect(panel.locator('.step.error')).toHaveCount(0);
  // Beside its title, Switch tab names the tab. Screenshot and Open a tab add nothing.
  await expect(panel.locator('.step-summary')).toHaveText([
    'Order form',
    /^\d+ characters from Order form$/,
  ]);
  expect(toolResults(llm)[0]).toMatch(/Screenshot of the visible area/);
  expect(toolResults(llm).at(-1)).toContain('Order form');

  const state = await browserState(helper);
  // The user's tab stayed in front through every step, screenshots included.
  expect(state.active).toBe(ids.other);
  expect(state.activated).toEqual([]);
  expect(state.groups).toEqual(['Look at this page and… · done']);
  // They weren't watching, so a notification says it finished.
  expect(state.notices).toEqual(['done']);
});

test('an approval reaches a user on another tab, and the task waits for it', async ({
  context,
  extensionId,
  llm,
}) => {
  const { site, panel, helper, ids } = await setUp(context, extensionId, llm, 'mock-text');
  llm.enqueue(
    { toolCalls: [{ name: 'read_page', arguments: {} }] },
    { toolCalls: [{ name: 'click', arguments: { ref: 'e5' } }] },
    { content: 'Saved it.' },
  );
  await send(panel, 'Save the order.');

  // The run waits: a notification asks, the group says so and the badge shows.
  await expect
    .poll(async () => {
      const state = await browserState(helper);
      return { groups: state.groups, notices: state.notices };
    })
    .toEqual({ groups: ['Save the order · needs you'], notices: ['approval'] });
  const badge = await helper.evaluate(() => chrome.action.getBadgeText({}));
  expect(badge).toBe('!');

  // Answered from the panel, the run goes on and the notice and badge go.
  const dialog = panel.getByRole('alertdialog', { name: 'Approve this action?' });
  await dialog.getByRole('button', { name: 'Allow once' }).click();
  await expect(panel.getByText('Saved it.')).toBeVisible();
  await expect(site.locator('#out')).toHaveText(/^saved/);
  const state = await browserState(helper);
  expect(state.active).toBe(ids.other);
  expect(state.activated).toEqual([]);
  expect(state.groups).toEqual(['Save the order · done']);
  expect(state.notices).toEqual(['done']);
  expect(await helper.evaluate(() => chrome.action.getBadgeText({}))).toBe('');
});

test('a chat reply goes on when the panel closes, and is there when it opens', async ({
  context,
  extensionId,
  llm,
}) => {
  const { helper, ids } = await setUp(context, extensionId, llm, 'mock-text');
  await helper.evaluate(async () => {
    const { settings } = await chrome.storage.local.get<{ settings: object }>('settings');
    await chrome.storage.local.set({ settings: { ...settings, mode: 'chat' } });
  });
  const url = `chrome-extension://${extensionId}/sidepanel.html?tab=${String(ids.form)}`;
  const panel = await context.newPage();
  await panel.goto(url);
  llm.enqueue({ content: 'word '.repeat(40) + 'END', chunkDelayMs: 25 });
  await send(panel, 'Write something long');
  await expect(panel.getByText(/word word/)).toBeVisible();
  await panel.close();

  // Reopened mid-reply, it picks the reply up and follows it to the end.
  const reopened = await context.newPage();
  await reopened.goto(url);
  await expect(reopened.getByText(/word END/)).toBeVisible();
  await reopened.close();

  // Closed again before the end of the next one, it is saved anyway.
  const third = await context.newPage();
  await third.goto(url);
  llm.enqueue({ content: 'more '.repeat(20) + 'DONE', chunkDelayMs: 25 });
  await send(third, 'And again');
  await expect(third.getByText(/more more/)).toBeVisible();
  await third.close();
  await expect
    .poll(() =>
      helper.evaluate(async (id) => {
        const all = await chrome.storage.session.get(`tabSession:${String(id)}`);
        return JSON.stringify(all);
      }, ids.form),
    )
    .toContain('more DONE');
  const last = await context.newPage();
  await last.goto(url);
  await expect(last.getByText(/more DONE/)).toBeVisible();
  await expect(last.getByText(/word END/)).toBeVisible();
});

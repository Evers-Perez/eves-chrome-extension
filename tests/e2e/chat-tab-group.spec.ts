// A chat works in one tab group: follow-up messages join the group the first
// one made, and keep its name and colour.
import type { BrowserContext, Page } from '@playwright/test';
import type { MockLlmServer } from '../mock-llm/server.ts';
import { send, toolResults } from './agent-helpers.ts';
import { expect, test } from './fixtures.ts';

async function setUp(context: BrowserContext, extensionId: string, llm: MockLlmServer) {
  llm.setPage('/start', '<!doctype html><title>Start page</title><h1>Start</h1>');
  llm.setPage('/opened', '<!doctype html><title>Opened page</title><h1>Opened</h1>');
  const site = await context.newPage();
  await site.goto(`${llm.url}/start`);
  const helper = await context.newPage();
  await helper.goto(`chrome-extension://${extensionId}/options.html`);
  await helper.evaluate(async (url) => {
    await chrome.storage.local.set({
      settings: { server: { baseUrl: url, apiKey: '', model: 'mock-text' }, mode: 'browse' },
    });
  }, llm.url);
  const start = await tabAt(helper, `${llm.url}/start`);
  const panel = await context.newPage();
  await panel.goto(`chrome-extension://${extensionId}/sidepanel.html?tab=${String(start)}`);
  await expect(panel.getByRole('radio', { name: 'Browse' })).toHaveAttribute(
    'aria-checked',
    'true',
  );
  return { helper, panel, start };
}

async function tabAt(helper: Page, url: string): Promise<number> {
  const id = await helper.evaluate(async (u) => (await chrome.tabs.query({ url: u }))[0]?.id, url);
  if (id === undefined) throw new Error(`No tab at ${url}`);
  return id;
}

/** Every tab group in the browser, by title, with the tabs in it. */
async function groups(helper: Page) {
  const found = await helper.evaluate(async () =>
    Promise.all(
      (await chrome.tabGroups.query({})).map(async (g) => ({
        id: g.id,
        title: g.title ?? '',
        color: g.color,
        windowId: g.windowId,
        tabs: (await chrome.tabs.query({ groupId: g.id })).map((t) => t.id ?? -1).sort(),
      })),
    ),
  );
  return found.sort((a, b) => a.title.localeCompare(b.title));
}

/** The first message of a chat: opens a second tab. Returns the group it leaves. */
async function firstTask(panel: Page, helper: Page, llm: MockLlmServer) {
  llm.enqueue(
    { toolCalls: [{ name: 'tabs_create', arguments: { url: `${llm.url}/opened` } }] },
    { content: 'Opened it.' },
  );
  await send(panel, 'Open the other page');
  await expect(panel.getByText('Opened it.')).toBeVisible();
  await expect
    .poll(async () => (await groups(helper)).map((g) => g.title))
    .toEqual(['Open the other page · done']);
  const [group] = await groups(helper);
  if (!group) throw new Error('The first task left no group.');
  return { group, opened: await tabAt(helper, `${llm.url}/opened`) };
}

/** A message that needs no tools. Waits until the task is over. */
async function nextTask(panel: Page, helper: Page, llm: MockLlmServer, text: string) {
  llm.enqueue({ content: `Reply to: ${text}` });
  await send(panel, text);
  await expect(panel.getByText(`Reply to: ${text}`)).toBeVisible();
  await expect
    .poll(() => helper.evaluate(() => chrome.storage.session.get('runningTasks')))
    .toEqual({ runningTasks: {} });
}

test('a follow-up works in the group the chat already has', async ({
  context,
  extensionId,
  llm,
}) => {
  const { helper, panel, start } = await setUp(context, extensionId, llm);
  const { group, opened } = await firstTask(panel, helper, llm);
  expect(group.tabs).toEqual([start, opened].sort());
  // A colour no new group would get, so keeping it can't be a coincidence.
  await helper.evaluate((id) => chrome.tabGroups.update(id, { color: 'pink' }), group.id);

  llm.enqueue(
    { toolCalls: [{ name: 'tabs_context', arguments: {} }] },
    { toolCalls: [{ name: 'switch_tab', arguments: { tabId: opened } }] },
    { toolCalls: [{ name: 'get_page_text', arguments: {} }] },
    { content: `${'reading '.repeat(60)}finished`, chunkDelayMs: 40 },
  );
  await send(panel, 'Now read what it says');

  // While it works, the group and the list of tasks both go by the chat's name.
  await expect(panel.getByText(/reading reading/)).toBeVisible();
  const kept = { ...group, color: 'pink' };
  expect(await groups(helper)).toEqual([{ ...kept, title: 'Open the other page' }]);
  const running = await helper.evaluate(() =>
    chrome.storage.session.get<{ runningTasks: Record<string, { title: string }> }>('runningTasks'),
  );
  expect(Object.values(running.runningTasks).map((t) => t.title)).toEqual(['Open the other page']);

  await expect(panel.getByText(/reading finished/)).toBeVisible();
  await expect
    .poll(() => groups(helper))
    .toEqual([{ ...kept, title: 'Open the other page · done' }]);

  // The tab the first task opened was listed, and the second could work in it.
  const [listed, switched, text] = toolResults(llm).slice(-3);
  expect(listed).toContain(`tab ${String(opened)}: Opened page`);
  expect(listed).toContain(`* tab ${String(start)}: Start page`);
  expect(switched).toBe(`Tab ${String(opened)} is now current.`);
  expect(text).toContain('Opened page');
  await expect(panel.locator('.step.error')).toHaveCount(0);
});

test('two chats keep different colours, also when one was done before the other began', async ({
  context,
  extensionId,
  llm,
}) => {
  const { helper, panel } = await setUp(context, extensionId, llm);
  await firstTask(panel, helper, llm);
  llm.setPage('/beside', '<!doctype html><title>Beside</title><h1>Beside</h1>');
  const beside = await context.newPage();
  await beside.goto(`${llm.url}/beside`);
  const besidePanel = await context.newPage();
  const besideId = await tabAt(helper, `${llm.url}/beside`);
  await besidePanel.goto(
    `chrome-extension://${extensionId}/sidepanel.html?tab=${String(besideId)}`,
  );
  await nextTask(besidePanel, helper, llm, 'Task beside');
  const shown = async () => (await groups(helper)).map((g) => [g.title, g.color]);
  expect(await shown()).toEqual([
    ['Open the other page · done', 'green'],
    ['Task beside · done', 'blue'],
  ]);

  // Both chats go on at once. Each reply waits until both groups have been seen at work.
  const seen = Promise.withResolvers<undefined>();
  llm.enqueue(
    { when: 'And here?', content: 'Done here.', hold: seen.promise },
    { when: 'And there?', content: 'Done there.', hold: seen.promise },
  );
  await send(panel, 'And here?');
  await send(besidePanel, 'And there?');
  await expect.poll(shown).toEqual([
    ['Open the other page', 'green'],
    ['Task beside', 'blue'],
  ]);
  seen.resolve(undefined);
  await expect(panel.getByText('Done here.')).toBeVisible();
  await expect(besidePanel.getByText('Done there.')).toBeVisible();
});

test('a task started beside a follow-up gets another colour than the group', async ({
  context,
  extensionId,
  llm,
}) => {
  const { helper, panel } = await setUp(context, extensionId, llm);
  const { group } = await firstTask(panel, helper, llm);
  // Blue is what a second task gets while the first one is green.
  await helper.evaluate((id) => chrome.tabGroups.update(id, { color: 'blue' }), group.id);
  llm.setPage('/beside', '<!doctype html><title>Beside</title><h1>Beside</h1>');
  const beside = await context.newPage();
  await beside.goto(`${llm.url}/beside`);
  const besidePanel = await context.newPage();
  const besideId = await tabAt(helper, `${llm.url}/beside`);
  await besidePanel.goto(
    `chrome-extension://${extensionId}/sidepanel.html?tab=${String(besideId)}`,
  );

  llm.enqueue(
    { when: 'And now?', content: `${'thinking '.repeat(80)}finished`, chunkDelayMs: 40 },
    { when: 'Task beside', content: 'Done beside.' },
  );
  await send(panel, 'And now?');
  await expect(panel.getByText(/thinking thinking/)).toBeVisible();
  await send(besidePanel, 'Task beside');
  await expect(besidePanel.getByText('Done beside.')).toBeVisible();
  expect((await groups(helper)).map((g) => [g.title.split(' · ')[0], g.color])).toEqual([
    ['Open the other page', 'blue'],
    ['Task beside', 'green'],
  ]);
  await expect(panel.getByText(/thinking finished/)).toBeVisible();
});

test("Chrome can't discard the group's tabs while a follow-up works", async ({
  context,
  extensionId,
  llm,
}) => {
  const { helper, panel } = await setUp(context, extensionId, llm);
  const { opened } = await firstTask(panel, helper, llm);
  const discardable = () =>
    helper.evaluate(async (id) => (await chrome.tabs.get(id)).autoDiscardable, opened);
  expect(await discardable()).toBe(true);

  llm.enqueue({ content: `${'thinking '.repeat(60)}finished`, chunkDelayMs: 40 });
  await send(panel, 'And now?');
  await expect(panel.getByText(/thinking thinking/)).toBeVisible();
  expect(await discardable()).toBe(false);
  await expect(panel.getByText(/thinking finished/)).toBeVisible();
  await expect.poll(discardable).toBe(true);
});

test('a follow-up can click again in a tab where the person pressed Cancel', async ({
  context,
  extensionId,
  llm,
}) => {
  const { helper, panel } = await setUp(context, extensionId, llm);
  await helper.evaluate(async () => {
    const { settings } = await chrome.storage.local.get<{ settings: object }>('settings');
    const permissions = { sites: { '127.0.0.1': 'allow' } };
    await chrome.storage.local.set({ settings: { ...settings, permissions } });
  });
  llm.setPage(
    '/opened',
    `<!doctype html><title>Opened page</title><button>Count up</button><p id="out">0</p>
    <script>
      const out = document.getElementById('out');
      document.querySelector('button').onclick = () => (out.textContent = Number(out.textContent) + 1);
    </script>`,
  );

  // The first task opens a tab and clicks there. The person presses Cancel, and it tries again.
  const canceled = Promise.withResolvers<undefined>();
  const click = { toolCalls: [{ name: 'click', arguments: { ref: 'e1' } }] };
  llm.enqueue(
    { toolCalls: [{ name: 'tabs_create', arguments: { url: `${llm.url}/opened` } }] },
    { toolCalls: [{ name: 'read_page', arguments: {} }] },
    click,
    { ...click, hold: canceled.promise },
    { content: 'Shall I go on?' },
  );
  const opening = context.waitForEvent('page');
  await send(panel, 'Count in the other page');
  const page = await opening;
  await expect(page.locator('#out')).toHaveText('1');
  const opened = await tabAt(helper, `${llm.url}/opened`);
  const [worker] = context.serviceWorkers();
  if (!worker) throw new Error('The extension has no service worker');
  // No script can press the button on Chrome's debugging bar. This is what it does:
  // Chrome lets go of the tab and tells the extension why.
  await worker.evaluate(async (tabId) => {
    await chrome.debugger.detach({ tabId });
    const { onDetach } = chrome.debugger as unknown as {
      onDetach: { dispatch: (source: { tabId: number }, reason: string) => void };
    };
    onDetach.dispatch({ tabId }, 'canceled_by_user');
  }, opened);
  canceled.resolve(undefined);
  await expect(panel.getByText('Shall I go on?')).toBeVisible();
  expect(toolResults(llm).at(-1)).toContain(
    'The user stopped the agent from controlling this tab (Cancel on the debugging bar).',
  );
  await expect(panel.locator('.step.error')).toHaveCount(1);
  await expect
    .poll(() => helper.evaluate(() => chrome.storage.session.get('runningTasks')))
    .toEqual({ runningTasks: {} });

  // The follow-up starts in the first tab and goes to the other one.
  llm.enqueue({ toolCalls: [{ name: 'switch_tab', arguments: { tabId: opened } }] }, click, {
    content: 'Counted once more.',
  });
  await send(panel, 'Go on');
  await expect(panel.getByText('Counted once more.')).toBeVisible();
  expect(toolResults(llm).at(-1)).toContain('Clicked [e1] button "Count up"');
  await expect(page.locator('#out')).toHaveText('2');
  await expect(panel.locator('.step.error')).toHaveCount(1);
});

test('a new chat in the same tab gets a group of its own', async ({
  context,
  extensionId,
  llm,
}) => {
  const { helper, panel, start } = await setUp(context, extensionId, llm);
  const { group, opened } = await firstTask(panel, helper, llm);
  await panel.getByRole('button', { name: 'New chat' }).click();
  await nextTask(panel, helper, llm, 'Something else');

  const after = await groups(helper);
  expect(after).toMatchObject([
    { id: group.id, title: 'Open the other page · done', tabs: [opened] },
    { title: 'Something else · done', tabs: [start] },
  ]);
});

test('a follow-up makes the group again when the person ungrouped the tabs', async ({
  context,
  extensionId,
  llm,
}) => {
  const { helper, panel, start } = await setUp(context, extensionId, llm);
  const { group, opened } = await firstTask(panel, helper, llm);
  await helper.evaluate(([a, b]) => chrome.tabs.ungroup([a, b]), [start, opened] as const);
  expect(await groups(helper)).toEqual([]);
  await nextTask(panel, helper, llm, 'And now?');

  const [again, ...rest] = await groups(helper);
  expect(rest).toEqual([]);
  expect(again).toMatchObject({ title: 'Open the other page · done', tabs: [start] });
  expect(again?.id).not.toBe(group.id);

  // The chat remembers the new group, not the one that is gone.
  await nextTask(panel, helper, llm, 'And then?');
  expect(await groups(helper)).toEqual([again]);
});

test('a follow-up leaves the tab in the window the person moved it to', async ({
  context,
  extensionId,
  llm,
}) => {
  const { helper, panel, start } = await setUp(context, extensionId, llm);
  const { group, opened } = await firstTask(panel, helper, llm);
  const moved = await helper.evaluate(
    async (tabId) => (await chrome.windows.create({ tabId }))?.id,
    start,
  );
  expect(moved).not.toBe(group.windowId);
  await nextTask(panel, helper, llm, 'And now?');

  const after = await groups(helper);
  expect(after).toHaveLength(2);
  expect(after.find((g) => g.windowId === group.windowId)).toMatchObject({ tabs: [opened] });
  expect(after.find((g) => g.windowId === moved)).toMatchObject({
    title: 'Open the other page · done',
    tabs: [start],
  });
});

test('a follow-up brings the tab back from a group the person made', async ({
  context,
  extensionId,
  llm,
}) => {
  const { helper, panel, start } = await setUp(context, extensionId, llm);
  const { group, opened } = await firstTask(panel, helper, llm);
  await helper.evaluate(async (tabId) => {
    const own = await chrome.tabs.create({ active: false });
    const mine = await chrome.tabs.group({ tabIds: [tabId, own.id ?? -1] });
    await chrome.tabGroups.update(mine, { title: 'Mine' });
  }, start);
  await nextTask(panel, helper, llm, 'And now?');

  const after = await groups(helper);
  expect(after.map((g) => g.title)).toEqual(['Mine', 'Open the other page · done']);
  expect(after[0]?.tabs).not.toContain(start);
  expect(after[1]).toEqual({ ...group, tabs: [start, opened].sort() });
});

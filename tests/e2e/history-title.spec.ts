// A chat's short title in the History view, in both modes, and in the tab
// group of a chat that goes from Chat to Browse.
import { readFileSync } from 'node:fs';
import type { Page } from '@playwright/test';
import type { MockLlmServer } from '../mock-llm/server.ts';
import { chatBodies, openHistory, send, setUpAgent } from './agent-helpers.ts';
import { expect, test } from './fixtures.ts';

const form = readFileSync(new URL('../fixtures/form.html', import.meta.url), 'utf8');

const REQUEST = 'can you go through my open PRs on GitHub and comment on the old ones';
const TRIMMED = 'Go through my open PRs on…';
const TITLE = 'Stale PR comments';

test.beforeEach(({ llm }) => {
  llm.setPage('/form', form);
});

const groupTitles = (page: Page) =>
  page.evaluate(async () => (await chrome.tabGroups.query({})).map((g) => g.title));

/** Every title the browser's tab groups get from now on, in order. */
async function recordTitles(page: Page): Promise<() => Promise<string[]>> {
  await page.evaluate(() => {
    const seen: string[] = [];
    Object.assign(window, { seen });
    chrome.tabGroups.onUpdated.addListener(({ title }) => {
      if (title && title !== seen.at(-1)) seen.push(title);
    });
  });
  return () => page.evaluate(() => (window as unknown as { seen: string[] }).seen);
}

/** The stored titles, by key. */
const storedTitles = (page: Page) =>
  page.evaluate(async () => {
    const all = await chrome.storage.local.get(null);
    return Object.keys(all).filter((key) => key.startsWith('chatTitle:'));
  });

const switchTo = (panel: Page, mode: 'Chat' | 'Browse') =>
  panel.getByRole('radio', { name: mode }).click();

async function chat(panel: Page, llm: MockLlmServer, text: string, answer: string) {
  llm.enqueue({ content: answer });
  await send(panel, text);
  await expect(panel.getByText(answer)).toBeVisible();
}

/** A task that reads the page and answers. */
async function runTask(panel: Page, llm: MockLlmServer, text: string, answer: string) {
  llm.enqueue({ toolCalls: [{ name: 'read_page', arguments: {} }] }, { content: answer });
  await send(panel, text);
  await expect(panel.getByText(answer)).toBeVisible();
}

/** What the title requests hold of the chat. */
const askedAbout = (llm: MockLlmServer) =>
  llm.titleRequests.map(
    (r) => (r.body as { messages: { content: string }[] }).messages.at(-1)?.content,
  );

test('after a task the row and the tab group say the same', async ({
  context,
  extensionId,
  llm,
}) => {
  llm.setTitleReply({ content: TITLE });
  const { panel } = await setUpAgent(context, extensionId, llm, { path: '/form' });
  await runTask(panel, llm, REQUEST, 'Left 3 comments.');
  await expect.poll(() => groupTitles(panel)).toEqual([`${TITLE} · done`]);

  const history = await openHistory(panel);
  await expect(history.locator('.history-title')).toHaveText([TITLE]);
  await expect(history.getByRole('button', { name: `Delete “${TITLE}”` })).toBeVisible();

  // A browser restart forgets the group and keeps the title.
  await panel.evaluate(async () => {
    const tabs = await chrome.tabs.query({ groupId: (await chrome.tabGroups.query({}))[0]?.id });
    await chrome.tabs.ungroup(tabs.map((t) => t.id ?? -1) as [number, ...number[]]);
    await chrome.storage.session.remove('chatGroups');
  });
  await history.getByRole('button', { name: 'Back to chat' }).click();
  const titles = await recordTitles(panel);
  await runTask(panel, llm, 'And now the rest', 'Left 2 more.');
  await expect.poll(titles).toEqual([TITLE, `${TITLE} · done`]);
  expect(llm.titleRequests).toHaveLength(1);
});

test('in Chat mode the row changes when the title arrives, and keeps it', async ({
  context,
  extensionId,
  llm,
}) => {
  const title = Promise.withResolvers<undefined>();
  llm.setTitleReply({ hold: title.promise, content: TITLE });
  const { panel } = await setUpAgent(context, extensionId, llm, { path: '/form', mode: 'chat' });
  await chat(panel, llm, REQUEST, 'Three are old.');

  const history = await openHistory(panel);
  const rows = history.locator('.history-title');
  await expect(rows).toHaveText([REQUEST]);
  await expect.poll(() => llm.titleRequests.length).toBe(1);

  // The panel saves the conversation again and again while the title comes.
  await history.getByRole('button', { name: 'Back to chat' }).click();
  const answer = Promise.withResolvers<undefined>();
  llm.enqueue({ hold: answer.promise, content: 'Two are drafts. '.repeat(20), chunkDelayMs: 20 });
  await send(panel, 'And the drafts?');
  await openHistory(panel);
  answer.resolve(undefined);
  title.resolve(undefined);
  await expect(rows).toHaveText([TITLE]);
  await expect(panel.getByRole('button', { name: 'Stop', exact: true })).toHaveCount(0);
  await expect(rows).toHaveText([TITLE]);

  // Two messages, one request, and the title outlives the page.
  expect(askedAbout(llm)).toEqual([REQUEST]);
  await panel.reload();
  await openHistory(panel);
  await expect(rows).toHaveText([TITLE]);

  // It goes with the chat.
  expect(await storedTitles(panel)).toHaveLength(1);
  await history.getByRole('button', { name: `Delete “${TITLE}”` }).click();
  await expect(history.getByText('No saved chats yet.')).toBeVisible();
  await expect.poll(() => storedTitles(panel)).toEqual([]);
});

test('clearing the history removes the titles', async ({ context, extensionId, llm }) => {
  llm.setTitleReply({ content: TITLE });
  const { panel } = await setUpAgent(context, extensionId, llm, { path: '/form', mode: 'chat' });
  await chat(panel, llm, REQUEST, 'Three are old.');
  await panel.getByRole('button', { name: 'New chat' }).click();
  await chat(panel, llm, 'What about issues?', 'Five are old.');
  const history = await openHistory(panel);
  await expect(history.locator('.history-title')).toHaveText([TITLE, TITLE]);
  await history.getByRole('button', { name: 'Clear history' }).click();
  await expect(history.getByText('No saved chats yet.')).toBeVisible();
  await expect.poll(() => storedTitles(panel)).toEqual([]);
});

test('without a title the row is the first message', async ({ context, extensionId, llm }) => {
  const { panel } = await setUpAgent(context, extensionId, llm, { path: '/form' });
  await runTask(panel, llm, REQUEST, 'Left 3 comments.');
  await panel.getByRole('button', { name: 'New chat' }).click();
  await switchTo(panel, 'Chat');
  await chat(panel, llm, 'What family are otters in?', 'Mustelids.');
  await expect.poll(() => llm.titleRequests.length).toBe(2);

  const history = await openHistory(panel);
  await expect(history.locator('.history-title')).toHaveText([
    'What family are otters in?',
    REQUEST,
  ]);
  await expect(panel.getByRole('alert')).toHaveCount(0);
});

test('search finds a chat by its title and by its first message', async ({
  context,
  extensionId,
  llm,
}) => {
  llm.setTitleReply({ content: TITLE });
  const { panel } = await setUpAgent(context, extensionId, llm, { path: '/form', mode: 'chat' });
  await chat(panel, llm, REQUEST, 'Three are old.');
  await panel.getByRole('button', { name: 'New chat' }).click();
  // The search box shows from seven chats on.
  await panel.evaluate(async () => {
    const { history } = await chrome.storage.local.get<{ history: object[] }>('history');
    const others = ['Otters', 'Granite', 'Tides', 'Ferns', 'Comets', 'Moss'].map((title, i) => ({
      id: `c${String(i)}`,
      title,
      createdAt: i,
      updatedAt: i,
      turns: 2,
      source: 'panel',
    }));
    await chrome.storage.local.set({ history: [...history, ...others] });
  });
  const history = await openHistory(panel);
  const rows = history.locator('.history-title');
  await expect(rows).toHaveCount(7);
  const search = history.getByRole('searchbox', { name: 'Search chats' });
  for (const word of ['github', 'stale']) {
    await search.fill(word);
    await expect(rows).toHaveText([TITLE]);
  }
});

test('a chat titled in Chat mode takes its title along to Browse', async ({
  context,
  extensionId,
  llm,
}) => {
  llm.setTitleReply({ content: TITLE });
  const { panel } = await setUpAgent(context, extensionId, llm, { path: '/form', mode: 'chat' });
  await chat(panel, llm, REQUEST, 'Three are old.');
  const history = await openHistory(panel);
  await expect(history.locator('.history-title')).toHaveText([TITLE]);
  await history.getByRole('button', { name: 'Back to chat' }).click();

  const titles = await recordTitles(panel);
  await switchTo(panel, 'Browse');
  await runTask(panel, llm, 'Leave a comment on each', 'Left 3 comments.');
  await expect.poll(titles).toEqual([TITLE, `${TITLE} · done`]);
  expect(askedAbout(llm)).toEqual([REQUEST]);
});

test('a title from Chat mode that comes during a task names its group', async ({
  context,
  extensionId,
  llm,
}) => {
  const title = Promise.withResolvers<undefined>();
  llm.setTitleReply({ hold: title.promise, content: TITLE });
  const { panel } = await setUpAgent(context, extensionId, llm, { path: '/form', mode: 'chat' });
  await chat(panel, llm, REQUEST, 'Three are old.');
  await expect.poll(() => llm.titleRequests.length).toBe(1);

  await switchTo(panel, 'Browse');
  await runTask(panel, llm, 'Leave a comment on each', 'Left 3 comments.');
  await expect.poll(() => groupTitles(panel)).toEqual(['Leave a comment on each · done']);
  title.resolve(undefined);
  await expect.poll(() => groupTitles(panel)).toEqual([`${TITLE} · done`]);
  expect(llm.titleRequests).toHaveLength(1);
});

test('a chat that got no title in Chat mode is not asked again in Browse', async ({
  context,
  extensionId,
  llm,
}) => {
  llm.setTitleReply({ error: { status: 500, body: 'out of memory' } });
  const { panel } = await setUpAgent(context, extensionId, llm, { path: '/form', mode: 'chat' });
  await chat(panel, llm, REQUEST, 'Three are old.');
  await expect.poll(() => llm.titleRequests.length).toBe(1);
  await switchTo(panel, 'Browse');
  await runTask(panel, llm, 'Leave a comment on each', 'Left 3 comments.');
  await expect.poll(() => groupTitles(panel)).toEqual(['Leave a comment on each · done']);
  expect(llm.titleRequests).toHaveLength(1);
});

test('a title is asked for with the first message, also when a later task gets it', async ({
  context,
  extensionId,
  llm,
}) => {
  llm.setTitleReply({ content: TITLE });
  const { panel } = await setUpAgent(context, extensionId, llm, { path: '/form' });
  llm.enqueue({ error: { status: 500, body: 'out of memory' } });
  await send(panel, REQUEST);
  await expect(panel.getByRole('alert')).toBeVisible();
  await expect.poll(() => groupTitles(panel)).toEqual([`${TRIMMED} · failed`]);
  expect(llm.titleRequests).toEqual([]);

  await runTask(panel, llm, 'Try that again', 'Left 3 comments.');
  await expect.poll(() => groupTitles(panel)).toEqual([`${TITLE} · done`]);
  expect(askedAbout(llm)).toEqual([REQUEST]);
});

test('a shortcut run on its own gets no title, and neither does its chat', async ({
  context,
  extensionId,
  llm,
}) => {
  llm.setTitleReply({ content: TITLE });
  const { panel } = await setUpAgent(context, extensionId, llm, { path: '/form' });
  const options = await context.newPage();
  await options.goto(`chrome-extension://${extensionId}/options.html`);
  const run = async (name: string, mode: 'chat' | 'browse') => {
    const added = options.getByRole('group', { name: 'New shortcut' });
    await added.getByLabel('Name').fill(name);
    await added.getByLabel('Mode').selectOption(mode);
    await added.getByLabel('Prompt').fill(`Say ${name}`);
    await added.getByRole('button', { name: 'Add shortcut' }).click();
    llm.enqueue({ content: `This is ${name}.` });
    const before = chatBodies(llm).length;
    await options
      .getByRole('group', { name: `Shortcut /${name}` })
      .getByRole('button', { name: 'Run now' })
      .click();
    await expect.poll(() => chatBodies(llm).length).toBe(before + 1);
  };
  await run('tides', 'browse');
  await run('haiku', 'chat');

  const history = await openHistory(panel);
  await expect(history.locator('.history-title')).toHaveText(['Say haiku', 'Say tides']);
  await history.getByRole('button', { name: /^Say haiku/ }).click();
  await expect(panel.getByText('This is haiku.')).toBeVisible();
  await runTask(panel, llm, 'Now read the form', 'It is a form.');
  await expect.poll(() => groupTitles(panel)).toContain('Now read the form · done');
  await openHistory(panel);
  await expect(history.locator('.history-title')).toHaveText(['Say haiku', 'Say tides']);
  expect(llm.titleRequests).toEqual([]);
});

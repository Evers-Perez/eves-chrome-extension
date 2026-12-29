// The model gives a chat a short title, once, and the chat's tab group goes by it.
import { readFileSync } from 'node:fs';
import type { BrowserContext, Page } from '@playwright/test';
import type { MockLlmServer } from '../mock-llm/server.ts';
import { chatBodies, send, setUpAgent } from './agent-helpers.ts';
import { expect, test } from './fixtures.ts';

const form = readFileSync(new URL('../fixtures/form.html', import.meta.url), 'utf8');

const REQUEST =
  'can you go through my open PRs on GitHub and leave a comment on any that have been waiting more than a week';
const TRIMMED = 'Go through my open PRs on…';
const TITLE = 'Stale PR comments';

const never = new Promise<never>(() => undefined);

async function setUp(context: BrowserContext, extensionId: string, llm: MockLlmServer) {
  llm.setPage('/form', form);
  const { panel } = await setUpAgent(context, extensionId, llm, { path: '/form' });
  return { panel, titles: await recordTitles(panel) };
}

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

const groupTitles = (page: Page) =>
  page.evaluate(async () => (await chrome.tabGroups.query({})).map((g) => g.title));

/** A task that reads the page and answers. */
async function runTask(panel: Page, llm: MockLlmServer, text: string, answer: string) {
  llm.enqueue({ toolCalls: [{ name: 'read_page', arguments: {} }] }, { content: answer });
  await send(panel, text);
  await expect(panel.getByText(answer)).toBeVisible();
}

test('the group goes from the request to the title', async ({ context, extensionId, llm }) => {
  const { panel, titles } = await setUp(context, extensionId, llm);
  const answer = Promise.withResolvers<undefined>();
  llm.setTitleReply({ content: TITLE });
  llm.enqueue(
    { toolCalls: [{ name: 'read_page', arguments: {} }] },
    { hold: answer.promise, content: 'Left 3 comments.' },
  );
  await send(panel, REQUEST);
  await expect.poll(titles).toEqual([TRIMMED, TITLE]);
  answer.resolve(undefined);
  await expect(panel.getByText('Left 3 comments.')).toBeVisible();
  await expect.poll(titles).toEqual([TRIMMED, TITLE, `${TITLE} · done`]);

  // A follow-up keeps the title and asks for no other.
  await runTask(panel, llm, 'And now the rest', 'Left 2 more.');
  await expect.poll(titles).toEqual([TRIMMED, TITLE, `${TITLE} · done`, TITLE, `${TITLE} · done`]);
  expect(llm.titleRequests).toHaveLength(1);
});

test('the title keeps saying that the task needs you, and names it in other panels', async ({
  context,
  extensionId,
  llm,
}) => {
  const { panel, titles } = await setUp(context, extensionId, llm);
  const title = Promise.withResolvers<undefined>();
  llm.setTitleReply({ hold: title.promise, content: TITLE });
  llm.enqueue(
    { toolCalls: [{ name: 'read_page', arguments: {} }] },
    { toolCalls: [{ name: 'click', arguments: { ref: 'e5' } }] },
    { content: 'Saved it.' },
  );
  await send(panel, REQUEST);
  await expect.poll(titles).toEqual([TRIMMED, `${TRIMMED} · needs you`]);

  llm.setPage('/other', '<!doctype html><title>Other</title><h1>Something else</h1>');
  const other = await context.newPage();
  await other.goto(`${llm.url}/other`);
  const otherId = await panel.evaluate(
    async (url) => (await chrome.tabs.query({ url }))[0]?.id,
    `${llm.url}/other`,
  );
  const otherPanel = await context.newPage();
  await otherPanel.goto(
    `chrome-extension://${extensionId}/sidepanel.html?tab=${String(otherId ?? -1)}`,
  );
  const tasks = otherPanel.getByRole('region', { name: 'Other tasks' });
  await expect(tasks).toContainText(TRIMMED);

  title.resolve(undefined);
  await expect(tasks).toContainText(TITLE);
  await expect(tasks).toContainText('needs you');
  await expect.poll(() => groupTitles(panel)).toEqual([`${TITLE} · needs you`]);

  await panel
    .getByRole('alertdialog', { name: 'Approve this action?' })
    .getByRole('button', { name: 'Allow once' })
    .click();
  await expect(panel.getByText('Saved it.')).toBeVisible();
  await expect.poll(() => groupTitles(panel)).toEqual([`${TITLE} · done`]);
});

test('the request for a title holds the message and nothing else', async ({
  context,
  extensionId,
  llm,
}) => {
  const { panel, titles } = await setUp(context, extensionId, llm);
  llm.setTitleReply({ content: TITLE });
  await panel.getByLabel('Files to attach').setInputFiles({
    name: 'notes.md',
    mimeType: 'text/markdown',
    buffer: Buffer.from('Slate is heavy.'),
  });
  await expect(panel.getByRole('button', { name: 'Remove notes.md' })).toBeVisible();
  await runTask(panel, llm, REQUEST, 'Left 3 comments.');
  await expect.poll(titles).toContain(`${TITLE} · done`);

  expect(llm.titleRequests.map((r) => r.body)).toEqual([
    {
      model: 'mock-text',
      messages: [
        { role: 'system', content: expect.any(String) },
        { role: 'user', content: REQUEST },
      ],
      max_tokens: 60,
      reasoning_effort: 'none',
      stream: true,
      stream_options: { include_usage: true },
    },
  ]);

  // The task's own requests have the file and the page, and know nothing of the title.
  const bodies = chatBodies(llm);
  expect(bodies.map((b) => b.messages.map((m) => m.role))).toEqual([
    ['system', 'user'],
    ['system', 'user', 'assistant', 'tool'],
  ]);
  expect(bodies[0]?.messages[1]?.content).toContain('Slate is heavy.');
  expect(bodies[1]?.messages[3]?.content).toContain('[e5]');
  expect(bodies[0]?.tools?.length).toBeGreaterThan(0);
  expect(bodies[1]?.tools).toEqual(bodies[0]?.tools);
  expect(JSON.stringify(bodies)).not.toContain(TITLE);
});

for (const [name, reply, expected] of [
  ['in quotes with a full stop', { content: '"Stale PR comments."' }, TITLE],
  [
    'that is a whole sentence',
    { content: 'The user wants comments on every pull request older than a week.' },
    TRIMMED,
  ],
  ['that is an error', { error: { status: 500, body: 'out of memory' } }, TRIMMED],
] as const) {
  test(`a reply ${name} leaves the group as "${expected}"`, async ({
    context,
    extensionId,
    llm,
  }) => {
    const { panel } = await setUp(context, extensionId, llm);
    llm.setTitleReply(reply);
    await runTask(panel, llm, REQUEST, 'Left 3 comments.');
    await expect.poll(() => groupTitles(panel)).toEqual([`${expected} · done`]);
    await expect(panel.getByRole('alert')).toHaveCount(0);
    await expect(panel.locator('.step')).toHaveCount(1);

    // One attempt, whatever came of it.
    await runTask(panel, llm, 'And now the rest', 'Left 2 more.');
    await expect.poll(() => groupTitles(panel)).toEqual([`${expected} · done`]);
    expect(llm.titleRequests).toHaveLength(1);
  });
}

test('a title that never comes is given up on, and the task is done without it', async ({
  context,
  extensionId,
  llm,
}) => {
  test.slow();
  const { panel, titles } = await setUp(context, extensionId, llm);
  llm.setTitleReply({ hold: never });
  await runTask(panel, llm, REQUEST, 'Left 3 comments.');
  await expect.poll(titles).toEqual([TRIMMED, `${TRIMMED} · done`]);
  expect(llm.titleRequests).toMatchObject([{ canceled: false }]);

  await expect.poll(() => llm.titleRequests[0]?.canceled, { timeout: 20_000 }).toBe(true);
  expect(await titles()).toEqual([TRIMMED, `${TRIMMED} · done`]);
  await expect(panel.getByRole('alert')).toHaveCount(0);
});

test('Stop cancels the request for a title', async ({ context, extensionId, llm }) => {
  const { panel, titles } = await setUp(context, extensionId, llm);
  llm.setTitleReply({ hold: never });
  llm.enqueue({ toolCalls: [{ name: 'read_page', arguments: {} }] }, { hold: never });
  await send(panel, REQUEST);
  await expect.poll(() => llm.titleRequests.length).toBe(1);
  await panel.getByRole('button', { name: 'Stop', exact: true }).click();
  // Well before the time limit.
  await expect.poll(() => llm.titleRequests[0]?.canceled, { timeout: 5_000 }).toBe(true);
  await expect.poll(titles).toEqual([TRIMMED, `${TRIMMED} · stopped`]);
});

test('a title that comes after the task names the group that is done', async ({
  context,
  extensionId,
  llm,
}) => {
  const { panel, titles } = await setUp(context, extensionId, llm);
  const title = Promise.withResolvers<undefined>();
  llm.setTitleReply({ hold: title.promise, content: TITLE });
  await runTask(panel, llm, REQUEST, 'Left 3 comments.');
  await expect.poll(titles).toEqual([TRIMMED, `${TRIMMED} · done`]);
  title.resolve(undefined);
  await expect.poll(titles).toEqual([TRIMMED, `${TRIMMED} · done`, `${TITLE} · done`]);
});

test('a title that comes during the next task is kept', async ({ context, extensionId, llm }) => {
  const { panel, titles } = await setUp(context, extensionId, llm);
  const title = Promise.withResolvers<undefined>();
  const answer = Promise.withResolvers<undefined>();
  llm.setTitleReply({ hold: title.promise, content: TITLE });
  await runTask(panel, llm, REQUEST, 'Left 3 comments.');
  await expect.poll(titles).toEqual([TRIMMED, `${TRIMMED} · done`]);

  llm.enqueue({ hold: answer.promise, content: 'Left 2 more.' });
  await send(panel, 'And now the rest');
  await expect.poll(() => chatBodies(llm).length).toBe(3);
  title.resolve(undefined);
  await expect.poll(() => groupTitles(panel)).toEqual([TITLE]);
  answer.resolve(undefined);
  await expect(panel.getByText('Left 2 more.')).toBeVisible();
  await expect.poll(() => groupTitles(panel)).toEqual([`${TITLE} · done`]);
  expect(llm.titleRequests).toHaveLength(1);
});

test('a scheduled shortcut keeps its own name', async ({ context, extensionId, llm }) => {
  const { panel, titles } = await setUp(context, extensionId, llm);
  llm.setTitleReply({ content: TITLE });
  const options = await context.newPage();
  await options.goto(`chrome-extension://${extensionId}/options.html`);
  const added = options.getByRole('group', { name: 'New shortcut' });
  await added.getByLabel('Name').fill('stale-prs');
  await added.getByLabel('Prompt').fill(REQUEST);
  await added.getByLabel('Start page (optional)').fill(`${llm.url}/form`);
  await added.getByRole('button', { name: 'Add shortcut' }).click();
  llm.enqueue({ toolCalls: [{ name: 'read_page', arguments: {} }] }, { content: 'Left 3.' });
  await options
    .getByRole('group', { name: 'Shortcut /stale-prs' })
    .getByRole('button', { name: 'Run now' })
    .click();
  await expect.poll(titles).toEqual(['Eves /stale-prs', 'Eves /stale-prs · done']);
  expect(chatBodies(llm)).toHaveLength(2);

  // A follow-up in the shortcut's chat doesn't ask for a title either.
  const conversation = await options.evaluate(async () => {
    const { scheduleState } = await chrome.storage.local.get<{
      scheduleState: Record<string, { lastConversationId: string }>;
    }>('scheduleState');
    return Object.values(scheduleState)[0]?.lastConversationId;
  });
  await panel.goto(
    `chrome-extension://${extensionId}/sidepanel.html?conversation=${conversation ?? ''}`,
  );
  await expect(panel.getByText('Left 3.')).toBeVisible();
  await runTask(panel, llm, 'And now the rest', 'Left 2 more.');
  await expect.poll(() => groupTitles(panel)).toEqual(['Eves /stale-prs · done']);
  expect(llm.titleRequests).toEqual([]);
});

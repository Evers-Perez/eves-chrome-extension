import { send, setUpAgent } from './agent-helpers.ts';
import { expect, test } from './fixtures.ts';

test('asks about the current page, sending its text with the question', async ({
  context,
  extensionId,
  llm,
}) => {
  llm.setPage(
    '/article',
    `<!doctype html><title>Otters</title><nav>Menu Home About</nav>
     <main><h1>Sea otters</h1><p>Sea otters hold hands while sleeping.</p></main>`,
  );
  const site = await context.newPage();
  await site.goto(`${llm.url}/article`);

  const panel = await context.newPage();
  await panel.goto(`chrome-extension://${extensionId}/options.html`);
  await panel.evaluate(async (url) => {
    await chrome.storage.local.set({
      settings: { server: { baseUrl: url, apiKey: '', model: 'mock-text' } },
    });
  }, llm.url);
  await panel.goto(`chrome-extension://${extensionId}/sidepanel.html`);

  await panel.getByRole('button', { name: 'Ask about this page' }).click();
  await expect(
    panel.getByRole('button', { name: 'Ask about this page: Otters', exact: true }),
  ).toHaveAttribute('aria-pressed', 'true');

  llm.enqueue({ content: 'They hold hands.' });
  await panel.getByRole('textbox', { name: 'Message' }).fill('What do otters do?');
  await panel.keyboard.press('Enter');
  await expect(panel.getByText('They hold hands.')).toBeVisible();

  // The question shows which page it was about, and the toggle resets.
  await expect(panel.locator('.page-chip')).toHaveText('Page: Otters');
  await expect(panel.getByRole('button', { name: 'Ask about this page' })).toHaveAttribute(
    'aria-pressed',
    'false',
  );

  const body = llm.requests.find((r) => r.path === '/v1/chat/completions')?.body as {
    messages: { role: string; content: string }[];
  };
  const question = body.messages.at(-1)?.content ?? '';
  expect(question).toContain('<page title="Otters"');
  expect(question).toContain('Sea otters hold hands while sleeping.');
  expect(question).not.toContain('Menu Home About');
  expect(question.endsWith('What do otters do?')).toBe(true);
});

test('the hidden word on a page chip does not make the panel scroll', async ({
  context,
  extensionId,
  llm,
}) => {
  llm.setPage('/article', '<!doctype html><title>Otters</title><p>Sea otters hold hands.</p>');
  const { panel } = await setUpAgent(context, extensionId, llm, { path: '/article', mode: 'chat' });
  await panel.setViewportSize({ width: 360, height: 400 });
  llm.enqueue({ content: 'Otters.\n\n'.repeat(30) }, { content: 'They hold hands.' });
  await send(panel, 'Write a lot');
  await expect(panel.getByText('Otters.', { exact: true })).toHaveCount(30);
  await panel.getByRole('button', { name: 'Ask about this page' }).click();
  await send(panel, 'What do otters do?');
  await expect(panel.getByText('They hold hands.')).toBeVisible();
  await expect(panel.locator('.page-chip')).toHaveText('Page: Otters');

  const overflow = (selector: string) =>
    panel.locator(selector).evaluate((el) => el.scrollHeight - el.clientHeight);
  // The conversation scrolls inside the panel. The panel itself never does.
  expect(await overflow('.messages')).toBeGreaterThan(0);
  expect(await overflow('html')).toBe(0);
});

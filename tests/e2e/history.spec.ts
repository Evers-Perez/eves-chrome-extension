import { readFileSync } from 'node:fs';
import { expect, test } from './fixtures.ts';
import { openHistory, send, setUpAgent } from './agent-helpers.ts';

const shop = readFileSync(new URL('../fixtures/shop.html', import.meta.url), 'utf8');

test('keeps past conversations to reopen and delete', async ({ context, extensionId, llm }) => {
  llm.setPage('/shop', shop);
  const { panel } = await setUpAgent(context, extensionId, llm, { path: '/shop', mode: 'chat' });

  llm.enqueue({ content: 'Otters are mustelids.' });
  await send(panel, 'What family are otters in?');
  await expect(panel.getByText('Otters are mustelids.')).toBeVisible();

  await panel.getByRole('button', { name: 'New chat' }).click();
  llm.enqueue({ content: 'Granite is igneous.' });
  await send(panel, 'What kind of rock is granite?');
  await expect(panel.getByText('Granite is igneous.')).toBeVisible();
  await expect(panel.getByText('Otters are mustelids.')).toHaveCount(0);

  const list = await openHistory(panel);
  await expect(list.getByRole('listitem')).toHaveCount(2);
  await expect(list.getByRole('listitem').first()).toContainText('What kind of rock is granite?');
  await list.getByRole('button', { name: /^What family are otters in/ }).click();
  await expect(panel.getByText('Otters are mustelids.')).toBeVisible();
  await expect(panel.getByText('Granite is igneous.')).toHaveCount(0);

  // The reopened conversation continues with its own history.
  llm.enqueue({ content: 'Sea otters use rocks as tools.' });
  await send(panel, 'Anything else?');
  await expect(panel.getByText('Sea otters use rocks as tools.')).toBeVisible();
  const last = llm.requests.filter((r) => r.path === '/v1/chat/completions').at(-1)?.body as {
    messages: { content: unknown }[];
  };
  expect(JSON.stringify(last.messages)).toContain('Otters are mustelids.');
  expect(JSON.stringify(last.messages)).not.toContain('granite');

  const again = await openHistory(panel);
  await again.getByRole('button', { name: /Delete “What kind of rock/ }).click();
  await expect(again.getByRole('listitem')).toHaveCount(1);
});

test('an agent run that ends after the panel closed is saved to history', async ({
  context,
  extensionId,
  llm,
}) => {
  llm.setPage('/shop', shop);
  const { panel } = await setUpAgent(context, extensionId, llm, { path: '/shop' });
  llm.enqueue(
    { toolCalls: [{ name: 'read_page', arguments: {} }], chunkDelayMs: 400 },
    { content: 'The cheapest rock is the river pebble.' },
  );
  await send(panel, 'Which rock is cheapest?');
  await expect(panel.locator('.step')).toHaveCount(1);
  await panel.close();

  const page = await context.newPage();
  await page.goto(`chrome-extension://${extensionId}/options.html`);
  await expect
    .poll(async () =>
      page.evaluate(async () => {
        const all = await chrome.storage.local.get(null);
        return JSON.stringify(Object.entries(all).filter(([k]) => k.startsWith('conversation:')));
      }),
    )
    .toContain('The cheapest rock is the river pebble.');
});

test('history opens as its own view over the chat and closes back to it', async ({
  context,
  extensionId,
  llm,
}) => {
  llm.setPage('/shop', shop);
  const { panel } = await setUpAgent(context, extensionId, llm, { path: '/shop', mode: 'chat' });
  // Seven saved conversations, two of them from yesterday, so the search box
  // and the date groups show.
  await panel.evaluate(async () => {
    const day = 24 * 60 * 60 * 1000;
    const now = Date.now();
    const titles = ['Otters', 'Granite', 'Tides', 'Ferns', 'Comets', 'Moss', 'Basalt'];
    const index = titles.map((title, i) => ({
      id: `c${String(i)}`,
      title,
      createdAt: now - i,
      updatedAt: i < 5 ? now - i : now - day - i,
      turns: 2,
      source: 'panel',
    }));
    const items: Record<string, unknown> = { history: index };
    for (const c of index) {
      items[`conversation:${c.id}`] = [
        { id: `${c.id}u`, role: 'user', text: c.title },
        {
          id: `${c.id}a`,
          role: 'assistant',
          content: `About ${c.title}.`,
          reasoning: '',
          status: 'done',
          startedAt: now,
        },
      ];
    }
    await chrome.storage.local.set(items);
  });
  await panel.reload();

  const toggle = panel.getByRole('button', { name: 'History', exact: true });
  await expect(toggle).toHaveAttribute('aria-pressed', 'false');
  const view = await openHistory(panel);
  await expect(toggle).toHaveAttribute('aria-pressed', 'true');
  await expect(view.getByRole('heading', { name: 'History', level: 2 })).toBeVisible();
  await expect(view).toBeFocused();
  // The composer sits under the view and can't be reached.
  const message = panel.getByRole('textbox', { name: 'Message' });
  await message.evaluate((el) => {
    el.focus();
  });
  await expect(message).not.toBeFocused();
  await expect(view).toBeFocused();

  await expect(view.getByRole('list', { name: 'Today' }).getByRole('listitem')).toHaveCount(5);
  await expect(view.getByRole('list', { name: 'Yesterday' }).getByRole('listitem')).toHaveCount(2);
  await view.getByRole('searchbox', { name: 'Search conversations' }).fill('er');
  await expect(view.getByRole('listitem')).toHaveText([/Otters/, /Ferns/]);
  // Escape clears the search first, then closes the view.
  await panel.keyboard.press('Escape');
  await expect(view.getByRole('listitem')).toHaveCount(7);
  await panel.keyboard.press('Escape');
  await expect(view).toBeHidden();
  await expect(toggle).toBeFocused();
  await expect(toggle).toHaveAttribute('aria-pressed', 'false');

  // Picking a conversation opens it, marks it as current and puts focus in
  // the message box.
  await toggle.click();
  await view.getByRole('button', { name: /^Ferns/ }).click();
  await expect(panel.getByText('About Ferns.')).toBeVisible();
  await expect(panel.getByRole('textbox', { name: 'Message' })).toBeFocused();
  await toggle.click();
  await expect(view.getByRole('button', { name: /^Ferns/ })).toHaveAttribute(
    'aria-current',
    'true',
  );
  await view.getByRole('button', { name: 'Back to chat' }).click();
  await expect(view).toBeHidden();
  await expect(toggle).toBeFocused();
});

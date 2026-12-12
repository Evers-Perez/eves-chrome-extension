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

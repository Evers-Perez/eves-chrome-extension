import { readFileSync } from 'node:fs';
import { expect, test } from './fixtures.ts';
import { chatBodies, send, setUpAgent, toolResults } from './agent-helpers.ts';

const shop = readFileSync(new URL('../fixtures/shop.html', import.meta.url), 'utf8');

test('saves a message as a shortcut and runs it from the / menu', async ({
  context,
  extensionId,
  llm,
}) => {
  llm.setPage('/shop', shop);
  const { panel } = await setUpAgent(context, extensionId, llm, { path: '/shop', mode: 'chat' });
  llm.enqueue({ content: 'Otters hold hands while sleeping.' });
  await send(panel, 'Tell me an otter fact.');
  await expect(panel.getByText('Otters hold hands while sleeping.')).toBeVisible();

  await panel.getByRole('button', { name: 'Save as shortcut' }).click();
  await panel.getByRole('textbox', { name: 'Shortcut name' }).fill('Otter Fact');
  await panel.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(panel.getByText('Saved as /otter-fact')).toBeVisible();

  llm.enqueue({ content: 'Otters have the densest fur of any animal.' });
  const box = panel.getByRole('combobox', { name: 'Message' });
  await panel.getByRole('textbox', { name: 'Message' }).fill('/ott');
  const menu = panel.getByRole('listbox', { name: 'Shortcuts and skills' });
  await expect(menu.getByRole('option', { selected: true })).toContainText('/otter-fact');
  await box.press('Enter');
  await expect(panel.getByText('Otters have the densest fur of any animal.')).toBeVisible();
  await expect(panel.locator('.message.user .page-chip')).toHaveText('/otter-fact');
  expect(JSON.stringify(chatBodies(llm).at(-1)?.messages.at(-1))).toContain(
    'Tell me an otter fact.',
  );
});

test('a browse shortcut from the settings starts on its own page', async ({
  context,
  extensionId,
  llm,
}) => {
  llm.setPage('/shop', shop);
  llm.setPage(
    '/about',
    '<!doctype html><title>About</title><main><h1>About us</h1><p>Founded by otters.</p></main>',
  );
  const { panel } = await setUpAgent(context, extensionId, llm, { path: '/shop' });

  const options = await context.newPage();
  await options.goto(`chrome-extension://${extensionId}/options.html`);
  const form = options.getByRole('group', { name: 'New shortcut' });
  await form.getByLabel('Name').fill('who-founded');
  await form.getByLabel('Prompt').fill('Who founded this shop?');
  await form.getByLabel('Start page (optional)').fill(`${llm.url}/about`);
  await form.getByRole('button', { name: 'Add shortcut' }).click();
  await expect(options.getByRole('group', { name: 'Shortcut /who-founded' })).toBeVisible();
  await options.close();

  llm.enqueue(
    { toolCalls: [{ name: 'get_page_text', arguments: {} }] },
    { content: 'Otters founded it.' },
  );
  await panel.bringToFront();
  await panel.getByRole('textbox', { name: 'Message' }).fill('/who');
  await panel.getByRole('option', { name: /who-founded/ }).click();
  await expect(panel.getByText('Otters founded it.')).toBeVisible();
  expect(toolResults(llm)[0]).toContain('Founded by otters.');
  expect(context.pages().some((p) => p.url() === `${llm.url}/about`)).toBe(true);
});

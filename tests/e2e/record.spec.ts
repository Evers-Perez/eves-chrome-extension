import { readFileSync } from 'node:fs';
import { expect, test } from './fixtures.ts';
import { setUpAgent } from './agent-helpers.ts';

const form = readFileSync(new URL('../fixtures/form.html', import.meta.url), 'utf8');

test('records a demonstrated workflow and saves it as a shortcut', async ({
  context,
  extensionId,
  llm,
}) => {
  llm.setPage('/form', form);
  llm.setPage('/about', '<!doctype html><title>About</title><h1>About us</h1>');
  const { site, panel } = await setUpAgent(context, extensionId, llm, { path: '/form' });

  await panel.getByRole('button', { name: 'Record a shortcut' }).click();
  const banner = panel.getByRole('status').filter({ hasText: 'Recording your steps' });
  await expect(banner).toContainText('“Order form”');

  // The user does the task in their tab, with real input (the recorder
  // ignores synthetic events, which a page could fake).
  await site.bringToFront();
  await site.locator('#name').click();
  await site.keyboard.type('Ada');
  await site.locator('#size').focus();
  await site.keyboard.press('L');
  await expect(site.locator('#size')).toHaveValue('Large');
  await site.locator('#gift').click();
  await site.locator('#pw').click();
  await site.keyboard.type('hunter2');
  await site.locator('#save').click();
  await expect(site.locator('#out')).toHaveText(/^saved Ada/);
  await site.goto(`${llm.url}/about`);

  await panel.bringToFront();
  await expect(banner).toContainText(/\d+ steps so far\./);
  await panel.getByRole('button', { name: 'Stop recording' }).click();

  const draft = panel.getByRole('region', { name: 'Recorded workflow' });
  await expect(draft.getByLabel('Start page')).toHaveValue(`${llm.url}/form`);
  const prompt = draft.getByLabel('Steps for the model');
  await expect(prompt).toHaveValue(
    [
      'Repeat this workflow, which I showed you step by step:',
      '1. Type "Ada" into the field "Name".',
      '2. Choose "Large" in the combobox "Size".',
      '3. Check the checkbox "Gift wrap".',
      '4. Enter my password in the field "Password" (ask me for it; do not guess).',
      '5. Click the button "Save".',
      `6. Go to ${llm.url}/about ("About").`,
      '',
      'Check that each step worked before the next. If a page looks different from what these steps expect, stop and tell me what you see.',
    ].join('\n'),
  );
  await expect(prompt).not.toHaveValue(/hunter2/);

  await draft.getByLabel('Shortcut name').fill('order');
  await draft.getByRole('button', { name: 'Save shortcut' }).click();
  await expect(draft.getByRole('status')).toContainText('Saved as /order');
  const stored = await panel.evaluate(async () => {
    const { shortcuts } = await chrome.storage.local.get<{
      shortcuts: { name: string; mode: string; startUrl: string }[];
    }>('shortcuts');
    return shortcuts[0];
  });
  expect(stored).toMatchObject({ name: 'order', mode: 'browse', startUrl: `${llm.url}/form` });
  await expect(banner).toHaveCount(0);
});

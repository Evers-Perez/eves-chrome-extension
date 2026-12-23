// Connects the built extension to the server in .env.local and has one short
// conversation. Run with `npm run test:live`.
import { expect, test } from '../e2e/fixtures.ts';

const url = process.env.EVES_SERVER_URL ?? '';
const apiKey = process.env.EVES_API_KEY ?? '';
const model = process.env.EVES_MODEL ?? '';

test.skip(!url || !model, 'Set EVES_SERVER_URL and EVES_MODEL in .env.local');

test('connects to the server and streams a reply', async ({ context, extensionId }) => {
  const options = await context.newPage();
  await options.goto(`chrome-extension://${extensionId}/options.html`);
  await options.getByLabel('Server address').fill(url);
  await options.getByLabel('API key').fill(apiKey);
  await options.getByRole('button', { name: 'Test connection' }).click();
  await expect(options.getByRole('status')).toContainText('Connected');
  await options.getByLabel('Model', { exact: true }).selectOption(model);
  await options.getByLabel('Reasoning effort', { exact: true }).selectOption('low');
  await options.getByLabel('Max tokens per reply').fill('512');
  await options.getByRole('button', { name: 'Save' }).click();
  await expect(options.getByText('Saved', { exact: true })).toBeVisible();

  const panel = await context.newPage();
  await panel.goto(`chrome-extension://${extensionId}/sidepanel.html`);
  await panel.getByRole('textbox', { name: 'Message' }).fill('Reply with the single word: pong');
  await panel.keyboard.press('Enter');
  await expect(panel.locator('.message.assistant[aria-busy="false"]')).toBeVisible();
  await expect(panel.getByRole('alert')).toBeHidden();
  await expect(panel.locator('.message.assistant .markdown')).toContainText(/pong/i);
});

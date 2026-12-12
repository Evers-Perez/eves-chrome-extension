import { expect, test } from './fixtures.ts';

test('settings: test the connection, pick a model and save', async ({
  context,
  extensionId,
  llm,
}) => {
  llm.setApiKey('test-key');
  const page = await context.newPage();
  await page.goto(`chrome-extension://${extensionId}/options.html`);

  await page.getByLabel('Server URL').fill(llm.url);
  await page.getByRole('button', { name: 'Test connection' }).click();
  await expect(page.getByRole('alert')).toContainText('rejected the API key');

  await page.getByLabel('API key').fill('test-key');
  await page.getByRole('button', { name: 'Test connection' }).click();
  await expect(page.getByRole('status')).toContainText('Connected: 2 models');

  await page.getByLabel('Model', { exact: true }).selectOption('mock-vision');
  await expect(page.getByLabel('Model capabilities')).toContainText('Images');

  await page.getByLabel('Step limit').fill('8');
  await page.getByLabel('Screenshots').selectOption('off');

  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('Saved', { exact: true })).toBeVisible();

  const stored = await page.evaluate(async () => chrome.storage.local.get('settings'));
  expect(stored).toMatchObject({
    settings: {
      server: { baseUrl: llm.url, apiKey: 'test-key', model: 'mock-vision' },
      agent: { maxSteps: 8, vision: 'off', reasoningEffort: 'low' },
    },
  });

  // Reopening the page shows the saved values and reconnects on its own.
  await page.reload();
  await expect(page.getByLabel('Server URL')).toHaveValue(llm.url);
  await expect(page.getByRole('status')).toContainText('Connected');
});

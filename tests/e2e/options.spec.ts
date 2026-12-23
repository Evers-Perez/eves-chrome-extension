import { expect, test } from './fixtures.ts';

test('settings: test the connection, pick a model and save', async ({
  context,
  extensionId,
  llm,
}) => {
  llm.setApiKey('test-key');
  const page = await context.newPage();
  await page.goto(`chrome-extension://${extensionId}/options.html`);

  await page.getByLabel('Server address').fill(llm.url);
  await page.getByRole('button', { name: 'Test connection' }).click();
  await expect(page.getByRole('alert')).toHaveText(
    "The server didn't accept the API key. Check the key in settings. (401: invalid api key)",
  );

  await page.getByLabel('API key').fill('test-key');
  await page.getByRole('button', { name: 'Test connection' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Connected:' })).toContainText(
    'Connected: 2 models',
  );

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
  await expect(page.getByLabel('Server address')).toHaveValue(llm.url);
  await expect(page.getByRole('status').filter({ hasText: 'Connected:' })).toBeVisible();
});

test('settings: a failed connection test says what to do, then the cause', async ({
  context,
  extensionId,
  llm,
}) => {
  const page = await context.newPage();
  await page.goto(`chrome-extension://${extensionId}/options.html`);
  const alert = page.getByRole('alert');

  await page.getByLabel('Server address').fill(`${llm.url}/api`);
  await page.getByRole('button', { name: 'Test connection' }).click();
  await expect(alert).toHaveText(
    "The server didn't find the model or the address. Check both in settings. (404: no route for GET /api/v1/models)",
  );

  // A web page where the model list should be. The cause is Chrome's own text.
  llm.setPage('/v1/models', '<!doctype html><title>Router</title>');
  await page.getByLabel('Server address').fill(llm.url);
  await page.getByRole('button', { name: 'Test connection' }).click();
  await expect(alert).toHaveText(
    /^Eves couldn't read the server's answer\. Check the address\. \(Unexpected token '<'.*\)$/,
  );
});

test('settings: add, change and remove site permissions', async ({ context, extensionId }) => {
  const page = await context.newPage();
  await page.goto(`chrome-extension://${extensionId}/options.html`);

  await page.getByRole('textbox', { name: 'Add a site' }).fill('https://www.Example.com/shop');
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await page.getByRole('textbox', { name: 'Add a site' }).fill('news.test');
  await page.getByRole('combobox', { name: 'Permission', exact: true }).selectOption('block');
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await page.getByRole('textbox', { name: 'Add a site' }).fill('nonsense');
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'Enter a site' })).toBeVisible();

  const list = page.getByRole('list', { name: 'Site permissions' });
  await expect(list.getByRole('listitem')).toHaveCount(2);
  // The name sits on one line beside its select instead of one letter per line.
  const name = list.getByText('example.com', { exact: true });
  const lines = await name.evaluate((el) => {
    const lineHeight = parseFloat(getComputedStyle(el).lineHeight);
    return Math.round(el.getBoundingClientRect().height / lineHeight);
  });
  expect(lines).toBe(1);
  await page.getByRole('combobox', { name: 'Permission for example.com' }).selectOption('ask');
  await page.getByRole('button', { name: 'Remove news.test' }).click();
  await page.getByRole('checkbox', { name: /plan to approve/ }).check();
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('status').filter({ hasText: /^Saved$/ })).toBeVisible();

  const { settings } = await page.evaluate(async () =>
    chrome.storage.local.get<{ settings: { permissions: Record<string, unknown> } }>('settings'),
  );
  expect(settings.permissions).toMatchObject({
    sites: { 'example.com': 'ask' },
    requirePlan: true,
    useBlocklist: true,
  });
});

test('settings: saving keeps permissions given elsewhere while the page was open', async ({
  context,
  extensionId,
}) => {
  const page = await context.newPage();
  await page.goto(`chrome-extension://${extensionId}/options.html`);
  await page.getByLabel('Step limit').fill('8');
  // Meanwhile, "Always allow on this site" in the panel.
  await page.evaluate(async () => {
    const { settings } = await chrome.storage.local.get<{ settings?: object }>('settings');
    await chrome.storage.local.set({
      settings: { ...settings, permissions: { sites: { 'shop.example': 'allow' } } },
    });
  });
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('Saved', { exact: true })).toBeVisible();
  const stored = await page.evaluate(async () => chrome.storage.local.get('settings'));
  expect(stored).toMatchObject({
    settings: { agent: { maxSteps: 8 }, permissions: { sites: { 'shop.example': 'allow' } } },
  });
});

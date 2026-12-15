import { expect, test } from './fixtures.ts';

// The page background in each theme, from src/ui/base.css.
const LIGHT_BG = 'rgb(251, 246, 234)';
const DARK_BG = 'rgb(1, 46, 27)';

test('appearance: the theme overrides the system scheme and updates open pages', async ({
  context,
  extensionId,
}) => {
  const panel = await context.newPage();
  await panel.emulateMedia({ colorScheme: 'light' });
  await panel.goto(`chrome-extension://${extensionId}/sidepanel.html`);
  const panelBody = panel.locator('body');
  await expect(panelBody).toHaveCSS('background-color', LIGHT_BG);

  const options = await context.newPage();
  await options.emulateMedia({ colorScheme: 'light' });
  await options.goto(`chrome-extension://${extensionId}/options.html`);
  const theme = options.getByRole('group', { name: 'Theme' });
  await expect(theme.getByRole('radio', { name: 'System' })).toBeChecked();

  // Dark with a light system scheme: both pages switch without a reload.
  await theme.getByRole('radio', { name: 'Dark' }).check();
  await expect(options.locator('body')).toHaveCSS('background-color', DARK_BG);
  await expect(panelBody).toHaveCSS('background-color', DARK_BG);
  const stored = await options.evaluate(async () => chrome.storage.local.get('settings'));
  expect(stored).toMatchObject({ settings: { appearance: { theme: 'dark' } } });

  // A reopened page starts in the chosen theme.
  await panel.reload();
  await expect(panel.locator('html')).toHaveAttribute('data-theme', 'dark');
  await expect(panelBody).toHaveCSS('background-color', DARK_BG);

  // Light with a dark system scheme.
  await panel.emulateMedia({ colorScheme: 'dark' });
  await theme.getByRole('radio', { name: 'Light' }).check();
  await expect(panelBody).toHaveCSS('background-color', LIGHT_BG);

  // System follows the scheme again.
  await theme.getByRole('radio', { name: 'System' }).check();
  await expect(panelBody).toHaveCSS('background-color', DARK_BG);
});

import { startMockLlmServer, type MockLlmServer } from '../mock-llm/server.ts';
import { expect, test } from './fixtures.ts';

test.use({ keepWelcome: true });

test('first install opens the welcome page, which finds a local server and sets it up', async ({
  context,
  extensionId,
}) => {
  // A server on Jan's usual port, for detection to find.
  let local: MockLlmServer;
  try {
    local = await startMockLlmServer(1337);
  } catch {
    test.skip(true, 'Port 1337 is in use on this machine');
    return;
  }
  try {
    const welcomeUrl = `chrome-extension://${extensionId}/welcome.html`;
    await expect.poll(() => context.pages().some((p) => p.url() === welcomeUrl)).toBe(true);
    const page = context.pages().find((p) => p.url() === welcomeUrl);
    if (!page) throw new Error('no welcome page');

    await expect(page).toHaveTitle('Set up Eves');
    await page.getByRole('button', { name: 'Find servers' }).click();
    const found = page.getByRole('list', { name: 'Servers found' });
    const jan = found.getByRole('listitem').filter({ hasText: 'http://localhost:1337' });
    await expect(jan).toContainText('2 models');
    await jan.getByRole('button', { name: 'Use this' }).click();

    const model = page.getByLabel('Model', { exact: true });
    await model.selectOption('mock-vision');
    await expect(
      page.getByText('Works in Chat and Browse, and can see screenshots.'),
    ).toBeVisible();
    await expect(page.getByRole('button', { name: 'Open side panel' })).toBeVisible();

    const settings = await page.evaluate(async () => {
      const { settings } = await chrome.storage.local.get<{
        settings: { server: { baseUrl: string; model: string } };
      }>('settings');
      return settings.server;
    });
    expect(settings).toEqual(
      expect.objectContaining({ baseUrl: 'http://localhost:1337', model: 'mock-vision' }),
    );

    // The side panel opens on this tab. It isn't one of Playwright's pages;
    // DevTools lists it.
    const tabId = await page.evaluate(async () => (await chrome.tabs.getCurrent())?.id);
    await page.getByRole('button', { name: 'Open side panel' }).click();
    const cdp = await context.newCDPSession(page);
    await expect
      .poll(async () => {
        const { targetInfos } = (await cdp.send('Target.getTargets')) as {
          targetInfos: { url: string }[];
        };
        return targetInfos.map((t) => t.url).filter((url) => url.includes('/sidepanel.html'));
      })
      .toEqual([`chrome-extension://${extensionId}/sidepanel.html?tab=${String(tabId)}`]);
  } finally {
    await local.close();
  }
});

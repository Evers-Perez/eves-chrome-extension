import { expect, test } from './fixtures.ts';

test('requests to the configured server arrive without the extension Origin header', async ({
  context,
  extensionId,
  llm,
}) => {
  const [worker] = context.serviceWorkers();
  if (!worker) throw new Error('no service worker');

  // Point the settings at the mock server; the background installs the rule.
  await worker.evaluate(async (url) => {
    await chrome.storage.local.set({ settings: { server: { baseUrl: url, model: 'mock-text' } } });
  }, llm.url);
  await expect
    .poll(() =>
      worker.evaluate(async () =>
        (await chrome.declarativeNetRequest.getDynamicRules()).map((r) => r.condition.urlFilter),
      ),
    )
    .toEqual([`|${llm.url}/`]);

  await worker.evaluate(async (url) => {
    await fetch(`${url}/v1/models`, { method: 'POST' });
  }, llm.url);
  const fromExtension = llm.requests.at(-1);
  expect(fromExtension?.headers.origin).toBeUndefined();

  // A request to another address keeps its Origin header.
  const page = await context.newPage();
  await page.goto(`chrome-extension://${extensionId}/options.html`);
  const other = llm.url.replace('127.0.0.1', 'localhost');
  await page.evaluate(async (u) => {
    await fetch(`${u}/v1/models`, { method: 'POST' });
  }, other);
  // The settings page also fetches the model list from the configured server,
  // so find this request by its host rather than taking the last one.
  const toOther = llm.requests.findLast(
    (r) => r.method === 'POST' && r.headers.host?.startsWith('localhost:') === true,
  );
  expect(toOther?.headers.origin).toBe(`chrome-extension://${extensionId}`);

  // A web page's own request to the server keeps its Origin header, so the
  // server can still refuse sites that try to call it.
  const site = await context.newPage();
  await site.goto(`${llm.url}/`);
  await site.evaluate(async () => {
    await fetch('/v1/models', { method: 'POST' });
  });
  expect(llm.requests.at(-1)?.headers.origin).toBe(llm.url);
});

test('a chat sent right after the server changes still has its Origin removed', async ({
  context,
  extensionId,
  llm,
}) => {
  const page = await context.newPage();
  await page.goto(`chrome-extension://${extensionId}/sidepanel.html`);
  // Change the server and send at once, before the background reacts.
  llm.enqueue({ content: 'pong' });
  await page.evaluate(async (url) => {
    await chrome.storage.local.set({
      settings: { server: { baseUrl: url, apiKey: '', model: 'mock-text' } },
    });
    const port = chrome.runtime.connect({ name: 'eves-chat' });
    port.postMessage({ type: 'chat.start', id: 'x', messages: [{ role: 'user', content: 'hi' }] });
  }, llm.url);
  await expect
    .poll(() => llm.requests.filter((r) => r.path === '/v1/chat/completions').length)
    .toBe(1);
  const chat = llm.requests.find((r) => r.path === '/v1/chat/completions');
  expect(chat?.headers.origin).toBeUndefined();
});

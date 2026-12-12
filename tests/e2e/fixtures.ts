// Playwright fixtures: a Chromium profile with the built extension loaded,
// its extension id, and a fresh mock LLM server per test.
import { chromium, test as base, type BrowserContext } from '@playwright/test';
import { fileURLToPath } from 'node:url';
import { startMockLlmServer, type MockLlmServer } from '../mock-llm/server.ts';

const EXTENSION_PATH = fileURLToPath(new URL('../../.output/chrome-mv3', import.meta.url));

interface Fixtures {
  context: BrowserContext;
  extensionId: string;
  llm: MockLlmServer;
}

export const test = base.extend<Fixtures>({
  // eslint-disable-next-line no-empty-pattern
  context: async ({}, use) => {
    const context = await chromium.launchPersistentContext('', {
      channel: 'chromium',
      args: [`--disable-extensions-except=${EXTENSION_PATH}`, `--load-extension=${EXTENSION_PATH}`],
    });
    await use(context);
    await context.close();
  },
  extensionId: async ({ context }, use) => {
    let [worker] = context.serviceWorkers();
    worker ??= await context.waitForEvent('serviceworker');
    const id = new URL(worker.url()).host;
    await use(id);
  },
  // eslint-disable-next-line no-empty-pattern
  llm: async ({}, use) => {
    const server = await startMockLlmServer();
    await use(server);
    await server.close();
  },
});

export const expect = test.expect;

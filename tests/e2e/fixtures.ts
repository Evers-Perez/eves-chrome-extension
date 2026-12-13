// Playwright fixtures: a Chromium profile with the built extension loaded,
// its extension id, and a fresh mock LLM server per test.
import { chromium, test as base, type BrowserContext } from '@playwright/test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { startMockLlmServer, type MockLlmServer } from '../mock-llm/server.ts';

const EXTENSION_PATH = fileURLToPath(new URL('../../.output/chrome-mv3', import.meta.url));

interface Fixtures {
  /** Keep the welcome tab that opens on install (closed by default). */
  keepWelcome: boolean;
  /** The browser profile folder (--user-data-dir). */
  profileDir: string;
  context: BrowserContext;
  extensionId: string;
  llm: MockLlmServer;
}

export const test = base.extend<Fixtures>({
  keepWelcome: [false, { option: true }],
  // eslint-disable-next-line no-empty-pattern
  profileDir: async ({}, use) => {
    const dir = mkdtempSync(join(tmpdir(), 'eves-profile-'));
    await use(dir);
    rmSync(dir, { recursive: true, force: true });
  },
  context: async ({ profileDir }, use) => {
    const context = await chromium.launchPersistentContext(profileDir, {
      channel: 'chromium',
      args: [`--disable-extensions-except=${EXTENSION_PATH}`, `--load-extension=${EXTENSION_PATH}`],
    });
    await use(context);
    await context.close();
  },
  extensionId: async ({ context, keepWelcome }, use) => {
    let [worker] = context.serviceWorkers();
    worker ??= await context.waitForEvent('serviceworker');
    const id = new URL(worker.url()).host;
    if (!keepWelcome) {
      // The install opens a welcome tab; close it so it cannot take focus mid-test.
      const welcomeUrl = `chrome-extension://${id}/welcome.html`;
      const welcome =
        context.pages().find((p) => p.url() === welcomeUrl) ??
        (await context
          .waitForEvent('page', {
            predicate: (p) => p.url() === welcomeUrl,
            timeout: 5_000,
          })
          .catch(() => undefined));
      await welcome?.close();
    }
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

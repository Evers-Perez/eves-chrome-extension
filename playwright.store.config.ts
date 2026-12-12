import { defineConfig } from '@playwright/test';

// Chrome Web Store screenshots (npm run store:screenshots). Not run in CI.
export default defineConfig({
  testDir: 'tests/store',
  workers: 1,
  timeout: 60_000,
  reporter: 'list',
});

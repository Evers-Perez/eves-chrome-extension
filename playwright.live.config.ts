import { defineConfig } from '@playwright/test';
import { existsSync } from 'node:fs';

// Live checks against a real LLM server. Not run in CI.
// Put the server in .env.local (git ignores it):
//   EVES_SERVER_URL=http://localhost:11434
//   EVES_API_KEY=            (optional)
//   EVES_MODEL=llama3.2:latest
if (existsSync('.env.local')) process.loadEnvFile('.env.local');

export default defineConfig({
  testDir: 'tests/live',
  workers: 1,
  timeout: 180_000,
  expect: { timeout: 120_000 },
  reporter: 'list',
});

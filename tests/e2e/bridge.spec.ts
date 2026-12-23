// The MCP bridge end to end: the bundled eves-bridge registered with this
// browser profile, an MCP client starting its server, and Eves running the
// tools in the browser under the user's permissions.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';
import type { Page } from '@playwright/test';
import { expect, test } from './fixtures.ts';

const BUNDLE = fileURLToPath(new URL('../../.output/eves-bridge.mjs', import.meta.url));
const form = readFileSync(new URL('../fixtures/form.html', import.meta.url), 'utf8');

interface TextResult {
  content: { type: string; text?: string }[];
  isError?: boolean;
}
const textOf = (result: unknown) =>
  (result as TextResult).content.map((c) => c.text ?? `[${c.type}]`).join('\n');

const bridgeStatus = (page: Page) =>
  page.evaluate(async () => {
    const { bridgeStatus } = await chrome.storage.session.get<{
      bridgeStatus?: { state: string; clients?: string[]; message?: string };
    }>('bridgeStatus');
    return bridgeStatus;
  });

test('an MCP client drives the browser through Eves, under the user’s permissions', async ({
  context,
  extensionId,
  profileDir,
  llm,
}) => {
  const bridgeDir = mkdtempSync(join(tmpdir(), 'eves-br-'));
  const env = { ...process.env, EVES_BRIDGE_DIR: bridgeDir };
  execFileSync(
    process.execPath,
    [BUNDLE, 'install', '--extension-id', extensionId, '--user-data-dir', profileDir],
    { env },
  );

  llm.setPage('/form', form);
  const settings = await context.newPage();
  await settings.goto(`chrome-extension://${extensionId}/options.html`);
  await settings.evaluate(async () => {
    await chrome.storage.local.set({
      settings: { permissions: { sites: { '127.0.0.1': 'allow' } } },
    });
  });
  const site = await context.newPage();
  await site.goto(`${llm.url}/form`);

  // Off by default: an MCP client sees no tools.
  await settings
    .getByRole('checkbox', { name: 'Let other apps use the browser through Eves' })
    .check();
  await expect.poll(async () => (await bridgeStatus(settings))?.state).toBe('connected');
  await expect(settings.getByRole('status').filter({ hasText: 'Connected' })).toBeVisible();

  const client = new Client({ name: 'test-agent', version: '1.0.0' });
  await client.connect(
    new StdioClientTransport({ command: process.execPath, args: [BUNDLE, 'mcp'], env }),
  );
  try {
    const names = (await client.listTools()).tools.map((t) => t.name);
    expect(names).toEqual(expect.arrayContaining(['read_page', 'click', 'form_input', 'navigate']));
    expect(names).not.toContain('gif_recording');
    expect(names).not.toContain('javascript');
    await expect(settings.getByRole('status')).toContainText('In use by: mcp');

    // Acting on an allowed site needs no approval.
    await site.bringToFront();
    const outline = textOf(await client.callTool({ name: 'read_page', arguments: {} }));
    expect(outline).toContain('[e5] button "Save"');
    await client.callTool({ name: 'form_input', arguments: { ref: 'e1', value: 'Grace' } });
    await client.callTool({ name: 'click', arguments: { ref: 'e5' } });
    await expect(site.locator('#out')).toHaveText(/^saved Grace/);

    // A risky action asks the user (by notification) and can be declined.
    const risky = client.callTool({ name: 'click', arguments: { ref: 'e6' } });
    let notice: string | undefined;
    await expect
      .poll(async () => {
        const ids = Object.keys(await settings.evaluate(() => chrome.notifications.getAll()));
        notice = ids.find((id) => id.startsWith('approval|bridge-'));
        return notice;
      })
      .toBeTruthy();
    const [, runId, approvalId] = (notice ?? '').split('|');
    // Answer the way the notification's Deny button does.
    await settings.evaluate(
      ([id, approval]) => {
        const port = chrome.runtime.connect({ name: 'eves-chat' });
        port.postMessage({ type: 'agent.approve', id, approvalId: approval, decision: 'deny' });
      },
      [runId, approvalId] as const,
    );
    const declined = (await risky) as TextResult;
    expect(declined.isError).toBe(true);
    expect(textOf(declined)).toMatch(/declined/i);
    await expect(site.locator('#out')).toHaveText(/^saved Grace/);

    // The tabs are in their own group.
    const groups = await settings.evaluate(() => chrome.tabGroups.query({}));
    expect(groups.map((g) => g.title)).toContain('Eves bridge');

    // Turning the bridge off cuts the MCP server off from the browser.
    await settings
      .getByRole('checkbox', { name: 'Let other apps use the browser through Eves' })
      .uncheck();
    await expect.poll(async () => (await bridgeStatus(settings))?.state).toBe('off');
    const after = (await client.callTool({ name: 'read_page', arguments: {} })) as TextResult;
    expect(after.isError).toBe(true);
    expect(textOf(after)).toMatch(/not reachable|closed the bridge/);
  } finally {
    await client.close();
  }
});

test('says what to do when the bridge is not installed', async ({ context, extensionId }) => {
  const settings = await context.newPage();
  await settings.goto(`chrome-extension://${extensionId}/options.html`);
  await settings
    .getByRole('checkbox', { name: 'Let other apps use the browser through Eves' })
    .check();
  await expect(settings.getByRole('status').filter({ hasText: "isn't installed" })).toContainText(
    `eves-bridge install --extension-id ${extensionId}`,
  );
});

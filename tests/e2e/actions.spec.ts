import { readFileSync } from 'node:fs';
import type { BrowserContext, Page } from '@playwright/test';
import type { MockLlmServer } from '../mock-llm/server.ts';
import { expect, test } from './fixtures.ts';

const form = readFileSync(new URL('../fixtures/form.html', import.meta.url), 'utf8');

async function setUp(
  context: BrowserContext,
  extensionId: string,
  llm: MockLlmServer,
  permissions: Record<string, unknown>,
) {
  llm.setPage('/form', form);
  const site = await context.newPage();
  await site.goto(`${llm.url}/form`);
  const panel = await context.newPage();
  await panel.goto(`chrome-extension://${extensionId}/options.html`);
  await panel.evaluate(
    async ([url, perms]) => {
      await chrome.storage.local.set({
        settings: {
          server: { baseUrl: url, apiKey: '', model: 'mock-text' },
          mode: 'browse',
          permissions: perms,
        },
      });
    },
    [llm.url, permissions] as const,
  );
  await panel.goto(`chrome-extension://${extensionId}/sidepanel.html`);
  return { site, panel };
}

async function send(panel: Page, text: string) {
  await panel.getByRole('textbox', { name: 'Message' }).fill(text);
  await panel.keyboard.press('Enter');
}

function toolResults(llm: MockLlmServer): string[] {
  const last = llm.requests.filter((r) => r.path === '/v1/chat/completions').at(-1)?.body as
    { messages: { role: string; content: unknown }[] } | undefined;
  return (last?.messages ?? [])
    .filter((m) => m.role === 'tool')
    .map((m) => (typeof m.content === 'string' ? m.content : JSON.stringify(m.content)));
}

test('types, presses keys, sets fields and clicks with real input on an allowed site', async ({
  context,
  extensionId,
  llm,
}) => {
  const { site, panel } = await setUp(context, extensionId, llm, {
    sites: { '127.0.0.1': 'allow' },
  });
  llm.enqueue(
    { toolCalls: [{ name: 'read_page', arguments: {} }] },
    { toolCalls: [{ name: 'type', arguments: { ref: 'e1', text: 'Ada' } }] },
    { toolCalls: [{ name: 'key', arguments: { keys: 'Enter' } }] },
    { toolCalls: [{ name: 'form_input', arguments: { ref: 'e2', value: 'Large' } }] },
    { toolCalls: [{ name: 'form_input', arguments: { ref: 'e3', value: true } }] },
    { toolCalls: [{ name: 'click', arguments: { ref: 'e5' } }] },
    { content: 'Saved the order.' },
  );
  await send(panel, 'Fill in the order for Ada, large, gift wrapped, and save it.');
  await expect(panel.getByText('Saved the order.')).toBeVisible();
  await expect(panel.locator('.step.error')).toHaveCount(0);
  await expect(panel.getByRole('alertdialog')).toHaveCount(0);

  await expect(site.locator('#keys')).toHaveText('enter in Ada');
  await expect(site.locator('#out')).toHaveText('saved Ada Large true trusted=true');
  expect(toolResults(llm).at(-1)).toContain('Clicked [e5] button "Save"');
});

test('asks before acting on an ask site, and confirms risky clicks', async ({
  context,
  extensionId,
  llm,
}) => {
  const { site, panel } = await setUp(context, extensionId, llm, {});
  llm.enqueue(
    { toolCalls: [{ name: 'read_page', arguments: {} }] },
    { toolCalls: [{ name: 'click', arguments: { ref: 'e5' } }] },
    { reasoning: 'Now delete it.', toolCalls: [{ name: 'click', arguments: { ref: 'e6' } }] },
    { content: 'The user did not want it deleted.' },
  );
  await send(panel, 'Save, then delete the order.');

  const dialog = panel.getByRole('alertdialog', { name: 'Approve this action?' });
  await expect(dialog.getByText('Click [e5] button "Save"')).toBeVisible();
  await dialog.getByRole('button', { name: 'Allow once' }).click();
  await expect(site.locator('#out')).toHaveText(/^saved/);

  await expect(dialog.getByText('This deletes or cancels something.')).toBeVisible();
  // The model is not thinking while it waits for the user.
  await expect(panel.getByRole('button', { name: /Thought for|Thoughts/ })).toBeVisible();
  await expect(panel.getByText('Thinking…')).toHaveCount(0);
  // Risky actions can only be allowed once.
  await expect(dialog.getByRole('button', { name: 'Always allow on this site' })).toHaveCount(0);
  await dialog.getByRole('button', { name: 'Deny' }).click();

  await expect(panel.getByText('The user did not want it deleted.')).toBeVisible();
  await expect(site.locator('#out')).toHaveText(/^saved/);
  expect(toolResults(llm).at(-1)).toContain('declined');
});

test('in Auto, acts on an ask site without asking, but still confirms risky clicks', async ({
  context,
  extensionId,
  llm,
}) => {
  const { site, panel } = await setUp(context, extensionId, llm, {});
  const approvals = panel.getByRole('radiogroup', { name: 'Approvals' });
  await expect(approvals.getByRole('radio', { name: 'Ask' })).toHaveAttribute(
    'aria-checked',
    'true',
  );
  await approvals.getByRole('radio', { name: 'Auto' }).click();
  await expect(approvals.getByRole('radio', { name: 'Auto' })).toHaveAttribute(
    'aria-checked',
    'true',
  );
  // The switch is the "Other sites" permission in the settings.
  const stored = await panel.evaluate(async () => chrome.storage.local.get('settings'));
  expect(stored).toMatchObject({ settings: { permissions: { defaultPolicy: 'allow' } } });

  llm.enqueue(
    { toolCalls: [{ name: 'read_page', arguments: {} }] },
    { toolCalls: [{ name: 'click', arguments: { ref: 'e5' } }] },
    { toolCalls: [{ name: 'click', arguments: { ref: 'e6' } }] },
    { content: 'Saved it and left it in place.' },
  );
  await send(panel, 'Save, then delete the order.');

  // The Save click needs no approval; the delete still does.
  const dialog = panel.getByRole('alertdialog', { name: 'Approve this action?' });
  await expect(dialog.getByText('This deletes or cancels something.')).toBeVisible();
  await expect(site.locator('#out')).toHaveText(/^saved/);
  await expect(
    site.locator('#__eves-indicator').getByText('Eves is working in this tab without asking'),
  ).toBeVisible();
  await dialog.getByRole('button', { name: 'Deny' }).click();

  await expect(panel.getByText('Saved it and left it in place.')).toBeVisible();
  expect(toolResults(llm).at(-2)).toContain('Clicked [e5] button "Save"');
  expect(toolResults(llm).at(-1)).toContain('declined');

  await approvals.getByRole('radio', { name: 'Ask' }).click();
  const after = await panel.evaluate(async () => chrome.storage.local.get('settings'));
  expect(after).toMatchObject({ settings: { permissions: { defaultPolicy: 'ask' } } });
});

test('shows an indicator on the page whose Stop button ends the run', async ({
  context,
  extensionId,
  llm,
}) => {
  const { site, panel } = await setUp(context, extensionId, llm, {});
  llm.enqueue(
    { toolCalls: [{ name: 'read_page', arguments: {} }] },
    { toolCalls: [{ name: 'click', arguments: { ref: 'e5' } }] },
  );
  await send(panel, 'Save the order.');
  const dialog = panel.getByRole('alertdialog', { name: 'Approve this action?' });
  await expect(dialog).toBeVisible();

  const indicator = site.locator('#__eves-indicator');
  await expect(indicator.getByText('Eves is working in this tab')).toBeVisible();
  await indicator.getByRole('button', { name: 'Stop' }).click();

  await expect(dialog).toBeHidden();
  await expect(indicator).toHaveCount(0);
  await expect(site.locator('#out')).toHaveText('');
  // Only the two scripted requests were made.
  expect(llm.requests.filter((r) => r.path === '/v1/chat/completions')).toHaveLength(2);
});

test('confirms typing into a focused password field, even on an allowed site', async ({
  context,
  extensionId,
  llm,
}) => {
  const { site, panel } = await setUp(context, extensionId, llm, {
    sites: { '127.0.0.1': 'allow' },
  });
  llm.enqueue(
    { toolCalls: [{ name: 'read_page', arguments: {} }] },
    { toolCalls: [{ name: 'click', arguments: { ref: 'e4' } }] },
    { toolCalls: [{ name: 'type', arguments: { text: 'hunter2' } }] },
    { content: 'Not typed.' },
  );
  await send(panel, 'Enter my password.');
  const dialog = panel.getByRole('alertdialog', { name: 'Approve this action?' });
  await expect(dialog.getByText('Type (hidden) into textbox "Password"')).toBeVisible();
  await expect(dialog.getByText(/sensitive information/)).toBeVisible();
  await dialog.getByRole('button', { name: 'Deny' }).click();
  await expect(panel.getByText('Not typed.')).toBeVisible();
  await expect(site.locator('#pw')).toHaveValue('');
});

test('batches several actions in one step and stops at the first error', async ({
  context,
  extensionId,
  llm,
}) => {
  const { site, panel } = await setUp(context, extensionId, llm, {
    sites: { '127.0.0.1': 'allow' },
  });
  llm.enqueue(
    { toolCalls: [{ name: 'read_page', arguments: {} }] },
    {
      toolCalls: [
        {
          name: 'batch',
          arguments: {
            actions: [
              { tool: 'type', args: { ref: 'e1', text: 'Lin' } },
              { tool: 'form_input', args: { ref: 'e2', value: 'Large' } },
              { tool: 'click', args: { ref: 'e5' } },
            ],
          },
        },
      ],
    },
    {
      toolCalls: [
        {
          name: 'batch',
          arguments: {
            actions: [
              { tool: 'click', args: { ref: 'e99' } },
              { tool: 'click', args: { ref: 'e6' } },
            ],
          },
        },
      ],
    },
    { content: 'Saved; the second batch stopped.' },
  );
  await send(panel, 'Save an order for Lin, large.');
  await expect(panel.getByText('Saved; the second batch stopped.')).toBeVisible();
  await expect(site.locator('#out')).toHaveText('saved Lin Large false trusted=true');

  const results = toolResults(llm);
  expect(results[1]).toMatch(/^1\. type: Typed 3 characters[\s\S]*\n3\. click: Clicked \[e5\]/);
  expect(results[2]).toContain('1. click failed: No element e99');
  expect(results[2]).toContain('Stopped; 1 action(s) not run.');
});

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
  // The steps name each element. The key step has its keys in the title and no summary before its
  // status, which is there for a screen reader.
  await expect(panel.locator('.step', { hasText: 'Press Enter' })).toHaveText('Press Enter, done');
  await expect(panel.locator('.step-summary').filter({ hasText: '"' })).toHaveText([
    '"Ada" → "Name"',
    '"Size" selected "Large"',
    '"Gift wrap" checked',
    '"Save"',
  ]);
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
  // The person reads the button's name; the ref is for the model only.
  await expect(dialog.getByText('Click "Save"', { exact: true })).toBeVisible();
  await expect(dialog).not.toContainText('[e5]');
  await dialog.getByRole('button', { name: 'Allow once' }).click();
  await expect(site.locator('#out')).toHaveText(/^saved/);

  await expect(dialog.getByText('This deletes or cancels something.')).toBeVisible();
  // The model is not thinking while it waits for the user.
  await expect(panel.getByRole('button', { name: /^Thinking( · \d+ s)?$/ })).toBeVisible();
  await expect(panel.getByText('Thinking…')).toHaveCount(0);
  // Risky actions can only be allowed once.
  await expect(dialog.getByRole('button', { name: 'Always allow on this site' })).toHaveCount(0);
  await dialog.getByRole('button', { name: 'Deny' }).click();

  await expect(panel.getByText('The user did not want it deleted.')).toBeVisible();
  await expect(site.locator('#out')).toHaveText(/^saved/);
  expect(toolResults(llm).at(-1)).toContain('declined');
});

test('says what an element with no name is when it asks', async ({ context, extensionId, llm }) => {
  const { site, panel } = await setUp(context, extensionId, llm, {});
  llm.setPage(
    '/unnamed',
    '<title>Unnamed</title><input id="q" /><input id="box" type="checkbox" /><input type="password" value="hunter2" />',
  );
  await site.goto(`${llm.url}/unnamed`);
  llm.enqueue(
    { toolCalls: [{ name: 'read_page', arguments: {} }] },
    { toolCalls: [{ name: 'click', arguments: { ref: 'e1' } }] },
    { toolCalls: [{ name: 'click', arguments: { ref: 'e2' } }] },
    { toolCalls: [{ name: 'form_input', arguments: { ref: 'e2', value: false } }] },
    { toolCalls: [{ name: 'click', arguments: { ref: 'e3' } }] },
    { content: 'Tried them all.' },
  );
  await send(panel, 'Try the controls.');

  const dialog = panel.getByRole('alertdialog', { name: 'Approve this action?' });
  for (const action of [
    'Click the text field',
    'Click the checkbox',
    'Uncheck the checkbox',
    'Click the password field',
  ]) {
    await expect(dialog.getByText(action, { exact: true })).toBeVisible();
    await dialog.getByRole('button', { name: 'Allow once' }).click();
  }
  await expect(panel.getByText('Tried them all.')).toBeVisible();
  await expect(site.locator('#box')).not.toBeChecked();
  // What the model reads about the same checkbox has not changed.
  expect(toolResults(llm).at(-3)).toContain('Clicked [e2] textbox "on".');
});

test('does not call a menu by its options when it asks', async ({ context, extensionId, llm }) => {
  const { site, panel } = await setUp(context, extensionId, llm, {});
  const options = '<option>Small</option><option>Large</option>';
  llm.setPage(
    '/menus',
    `<title>Menus</title><label>Size <select>${options}</select></label><select id="bare">${options}</select>`,
  );
  await site.goto(`${llm.url}/menus`);
  const bare = await site.locator('#bare').boundingBox();
  const width = await site.evaluate(() => innerWidth);
  // Screenshots are 1024 px wide.
  const at = (v = 0, size = 0) => Math.round(((v + size / 2) * Math.min(width, 1024)) / width);
  llm.enqueue(
    { toolCalls: [{ name: 'read_page', arguments: {} }] },
    { toolCalls: [{ name: 'type', arguments: { ref: 'e1', text: 'L' } }] },
    { toolCalls: [{ name: 'key', arguments: { keys: 'End' } }] },
    { toolCalls: [{ name: 'click', arguments: { ref: 'e2' } }] },
    {
      toolCalls: [
        {
          name: 'click',
          arguments: { coordinate: [at(bare?.x, bare?.width), at(bare?.y, bare?.height)] },
        },
      ],
    },
    { content: 'Left the menus alone.' },
  );
  await send(panel, 'Try the menus.');

  const dialog = panel.getByRole('alertdialog', { name: 'Approve this action?' });
  for (const action of [
    'Type "L" into "Size"',
    'Press End in "Size"',
    'Click the drop-down',
    'Click the drop-down',
  ]) {
    await expect.soft(dialog.locator('p').last()).toHaveText(action);
    await dialog.getByRole('button', { name: 'Deny' }).click();
  }
  await expect(panel.getByText('Left the menus alone.')).toBeVisible();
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
  await expect(dialog.getByText('Type (hidden) into "Password"', { exact: true })).toBeVisible();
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

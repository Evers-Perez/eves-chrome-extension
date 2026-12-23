// What a failed step tells the person in its closed row, in a real browser.
import { readFileSync } from 'node:fs';
import type { Page } from '@playwright/test';
import { openHistory, send, setUpAgent, toolResults } from './agent-helpers.ts';
import { expect, test } from './fixtures.ts';

const form = readFileSync(new URL('../fixtures/form.html', import.meta.url), 'utf8');

const rows = (panel: Page) => panel.getByRole('list', { name: 'Steps' }).getByRole('button');

test('a denied action says so in its closed row, and the details keep the full error', async ({
  context,
  extensionId,
  llm,
}) => {
  llm.setPage('/form', form);
  const { panel } = await setUpAgent(context, extensionId, llm, { path: '/form' });
  llm.enqueue(
    { toolCalls: [{ name: 'read_page', arguments: {} }] },
    { toolCalls: [{ name: 'click', arguments: { ref: 'e5' } }] },
    { toolCalls: [{ name: 'click', arguments: { ref: 'e99' } }] },
    { toolCalls: [{ name: 'click', arguments: {} }] },
    { content: 'Left it alone.' },
  );
  await send(panel, 'Save the order.');
  const dialog = panel.getByRole('alertdialog', { name: 'Approve this action?' });
  await dialog.getByRole('button', { name: 'Deny' }).click();
  await expect(panel.getByText('Left it alone.')).toBeVisible();

  // The browser puts a space between the parts of a row.
  const [, denied, missing, wrong] = await rows(panel).all();
  if (!denied || !missing || !wrong) throw new Error('A step is missing');
  await expect(denied).toHaveAccessibleName(/^Click ?, failed You denied this action\.$/);
  await expect(missing).toHaveAccessibleName(
    /^Click ?, failed Eves couldn't find that on the page\.$/,
  );
  // A mistake of the model's own is nothing to tell the person.
  await expect(wrong).toHaveAccessibleName(/^Click ?, failed$/);

  const error = 'The user declined this action. Do not retry it; ask the user how to proceed.';
  await expect(panel.getByText(error)).toHaveCount(0);
  await denied.click();
  await expect(panel.getByText(error)).toBeVisible();
  expect(toolResults(llm)[1]).toBe(`Error: ${error}`);
  expect(toolResults(llm)[2]).toBe(
    'Error: No element e99 on the page now. The page may have changed; call read_page or find again.',
  );
});

test('stopping while Eves asks says that you stopped the task, also from the history', async ({
  context,
  extensionId,
  llm,
}) => {
  llm.setPage('/form', form);
  const { panel } = await setUpAgent(context, extensionId, llm, { path: '/form' });
  llm.enqueue(
    { toolCalls: [{ name: 'read_page', arguments: {} }] },
    { toolCalls: [{ name: 'click', arguments: { ref: 'e5' } }] },
  );
  await send(panel, 'Save the order.');
  await expect(panel.getByRole('alertdialog', { name: 'Approve this action?' })).toBeVisible();
  await panel.getByRole('button', { name: 'Stop' }).click();
  await expect(panel.getByText('Stopped.', { exact: true })).toBeVisible();
  await expect(rows(panel).nth(1)).toHaveAccessibleName(
    /^Click ?, failed You stopped this task\.$/,
  );

  await panel.getByRole('button', { name: 'New chat' }).click();
  await expect(rows(panel)).toHaveCount(0);
  const history = await openHistory(panel);
  await history.getByRole('button', { name: /^Save the order/ }).click();
  await expect(rows(panel).nth(1)).toHaveAccessibleName(
    /^Click ?, failed You stopped this task\.$/,
  );
});

test('the reason is whole in a narrow panel, and the title keeps its place', async ({
  context,
  extensionId,
  llm,
}) => {
  llm.setPage('/form', form);
  const { panel } = await setUpAgent(context, extensionId, llm, { path: '/form' });
  const blocked = 'https://www.chase.com/a-page-with-an-address-that-is-far-too-long-for-one-row';
  llm.enqueue(
    { toolCalls: [{ name: 'navigate', arguments: { url: blocked } }] },
    { toolCalls: [{ name: 'click', arguments: {} }] },
    { content: 'Not allowed.' },
  );
  await send(panel, 'Open my bank.');
  await expect(panel.getByText('Not allowed.')).toBeVisible();
  const reason = panel.getByText(/^Eves isn't allowed on chase\.com\./);
  await expect(reason).toHaveText(/You can allow it in the settings\.$/);

  for (const width of [320, 400, 1280]) {
    await panel.setViewportSize({ width, height: 720 });
    const row = await rows(panel)
      .first()
      .evaluate((el) => {
        const box = (selector: string) => {
          const part = el.querySelector(selector);
          if (!part) throw new Error(`No ${selector} in the row`);
          const { left, right, top, bottom } = part.getBoundingClientRect();
          return { left, right, top, bottom, cut: part.scrollWidth > part.clientWidth };
        };
        return {
          right: el.getBoundingClientRect().right,
          icon: box('.step-icon'),
          title: box('.step-title'),
          reason: box('.step-reason'),
        };
      });
    expect(row.reason.cut, `cut at ${String(width)}`).toBe(false);
    expect(row.reason.right).toBeLessThanOrEqual(row.right);
    // The title stays beside the icon, and the reason starts under the title.
    expect(row.title.top).toBeLessThan(row.icon.bottom);
    expect(row.reason.top).toBeGreaterThanOrEqual(row.title.bottom);
    expect(Math.abs(row.reason.left - row.title.left)).toBeLessThan(1);
    expect(
      await panel.evaluate(() => {
        const page = document.documentElement;
        return page.scrollWidth - page.clientWidth;
      }),
    ).toBe(0);
  }
});

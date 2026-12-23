// A field is named by its label, not by what is typed in it: to the model, in
// the approval prompt, in the panel's steps and in a recorded shortcut.
import { chatBodies, send, setUpAgent, toolResults } from './agent-helpers.ts';
import { expect, test } from './fixtures.ts';

/** The tool results without the page line that some of them end with. */
const actions = (results: string[]) => results.map((r) => r.replace(/ Page: .*$/s, ''));

test('asks to click an unlabelled password field without its value', async ({
  context,
  extensionId,
  llm,
}) => {
  llm.setPage('/login', '<title>Login</title><input type="password" value="hunter2" />');
  const { panel } = await setUpAgent(context, extensionId, llm, { path: '/login' });
  llm.enqueue(
    { toolCalls: [{ name: 'read_page', arguments: {} }] },
    { toolCalls: [{ name: 'click', arguments: { ref: 'e1' } }] },
    { content: 'Clicked it.' },
  );
  await send(panel, 'Click the field.');

  const dialog = panel.getByRole('alertdialog', { name: 'Approve this action?' });
  await expect(dialog.getByText('Click the password field', { exact: true })).toBeVisible();
  await expect(dialog).not.toContainText('hunter2');
  await dialog.getByRole('button', { name: 'Allow once' }).click();
  await expect(panel.getByText('Clicked it.')).toBeVisible();

  await expect(panel.locator('.step', { hasText: 'Click' })).toContainText('the password field');
  await expect(panel.locator('body')).not.toContainText('hunter2');
  expect(toolResults(llm)[0]).toContain('[e1] textbox value=(hidden)');
  expect(actions(toolResults(llm))[1]).toBe('Clicked [e1] textbox.');
  expect(JSON.stringify(chatBodies(llm))).not.toContain('hunter2');
});

test('names fields by their labels and buttons by their text in every tool result', async ({
  context,
  extensionId,
  llm,
}) => {
  llm.setPage(
    '/fields',
    `<title>Fields</title>
    <input type="password" value="hunter2" />
    <input value="typed text" />
    <label>City <input value="Oslo" /></label>
    <input placeholder="Your street" value="Main St" />
    <input type="submit" value="Save" />
    <input type="button" value="Preview" />
    <input type="reset" value="Start over" />
    <textarea>first words</textarea>
    <div contenteditable="true"><p>half a draft</p></div>
    <div contenteditable="true" aria-label="Notes">half a note</div>`,
  );
  const { site, panel } = await setUpAgent(context, extensionId, llm, {
    path: '/fields',
    permissions: { sites: { '127.0.0.1': 'allow' } },
    agent: { maxSteps: 40 },
  });
  await site.locator('textarea').fill('other words');
  const draft = await site.locator('p').boundingBox();
  const width = await site.evaluate(() => innerWidth);
  // Screenshots are 1024 px wide.
  const at = (v = 0, size = 0) => Math.round(((v + size / 2) * Math.min(width, 1024)) / width);
  const coordinate = [at(draft?.x, draft?.width), at(draft?.y, draft?.height)];

  const calls: [string, Record<string, unknown>, string][] = [
    ['hover', { ref: 'e1' }, 'Hovering over [e1] textbox.'],
    ['drag', { from_ref: 'e1', to_ref: 'e2' }, 'Dragged [e1] textbox to [e2] textbox.'],
    ['drag', { from_ref: 'e2', to_ref: 'e1' }, 'Dragged [e2] textbox to [e1] textbox.'],
    ['click', { ref: 'e2' }, 'Clicked [e2] textbox.'],
    ['click', { ref: 'e3' }, 'Clicked [e3] textbox "City".'],
    ['click', { ref: 'e4' }, 'Clicked [e4] textbox "Your street".'],
    ['hover', { ref: 'e5' }, 'Hovering over [e5] textbox "Save".'],
    ['click', { ref: 'e6' }, 'Clicked [e6] textbox "Preview".'],
    ['hover', { ref: 'e7' }, 'Hovering over [e7] textbox "Start over".'],
    ['click', { ref: 'e8' }, 'Clicked [e8] textbox.'],
    ['click', { ref: 'e9' }, 'Clicked [e9] div.'],
    ['click', { coordinate }, `Clicked div at (${coordinate.join(', ')}).`],
    ['type', { ref: 'e9', text: 'x' }, 'Typed 1 characters into [e9] textbox.'],
    ['key', { keys: 'End' }, 'Pressed End in textbox.'],
    ['click', { ref: 'e10' }, 'Clicked [e10] div "Notes".'],
  ];
  llm.enqueue(
    { toolCalls: [{ name: 'read_page', arguments: {} }] },
    ...calls.map(([name, args]) => ({ toolCalls: [{ name, arguments: args }] })),
    { content: 'Tried them all.' },
  );
  await send(panel, 'Try the fields.');
  await expect(panel.getByText('Tried them all.')).toBeVisible({ timeout: 20_000 });

  expect(actions(toolResults(llm)).slice(1)).toEqual(calls.map(([, , result]) => result));
  await expect(panel.locator('body')).not.toContainText(/hunter2|typed text|half a/);
});

test('asks before it clicks a risky block that cannot be edited inside an editable area', async ({
  context,
  extensionId,
  llm,
}) => {
  const block = '<div contenteditable="false"><span>Delete</span></div>';
  llm.setPage(
    '/editors',
    `<title>Editors</title>
    <div contenteditable="true" aria-label="Page body">${block}</div>
    <div contenteditable="true">${block}</div>
    <div contenteditable="true" role="textbox"><p>half a draft</p>${block}</div>`,
  );
  const { site, panel } = await setUpAgent(context, extensionId, llm, {
    path: '/editors',
    permissions: { sites: { '127.0.0.1': 'allow' } },
  });
  const width = await site.evaluate(() => innerWidth);
  // Screenshots are 1024 px wide.
  const at = (v = 0, size = 0) => Math.round(((v + size / 2) * Math.min(width, 1024)) / width);
  const points: number[][] = [];
  for (const span of await site.locator('span').all()) {
    const box = await span.boundingBox();
    points.push([at(box?.x, box?.width), at(box?.y, box?.height)]);
  }
  llm.enqueue(
    ...points.map((coordinate) => ({
      toolCalls: [{ name: 'click', arguments: { coordinate } }],
    })),
    { content: 'Clicked them all.' },
  );
  await send(panel, 'Click the blocks.');

  const dialog = panel.getByRole('alertdialog', { name: 'Approve this action?' });
  for (let asked = 1; asked <= points.length; asked++) {
    await expect(dialog.getByText('Click "Delete"', { exact: true })).toBeVisible();
    await expect(dialog).toContainText('This deletes or cancels something.');
    await dialog.getByRole('button', { name: 'Allow once' }).click();
    await expect.poll(() => toolResults(llm).length).toBe(asked);
  }
  await expect(panel.getByText('Clicked them all.')).toBeVisible();
  const where = points.map((p) => `at (${p.join(', ')}).`);
  expect(actions(toolResults(llm))).toEqual([
    `Clicked span "Delete" ${where[0]}`,
    `Clicked span "Delete" ${where[1]}`,
    `Clicked textbox "Delete" ${where[2]}`,
  ]);
});

test('asks before it clicks a risky submit button by its position', async ({
  context,
  extensionId,
  llm,
}) => {
  llm.setPage(
    '/account',
    `<title>Account</title>
    <input type="submit" value="Delete account" style="position: fixed; inset: 0"
      onclick="document.title = 'Deleted'" />`,
  );
  const { site, panel } = await setUpAgent(context, extensionId, llm, {
    path: '/account',
    permissions: { sites: { '127.0.0.1': 'allow' } },
  });
  llm.enqueue({ toolCalls: [{ name: 'click', arguments: { coordinate: [20, 10] } }] });
  await send(panel, 'Click the button.');

  const dialog = panel.getByRole('alertdialog', { name: 'Approve this action?' });
  await expect(dialog.getByText('Click "Delete account"', { exact: true })).toBeVisible();
  await expect(dialog).toContainText('This deletes or cancels something.');
  await expect(site).toHaveTitle('Account');
});

test('records a key pressed in an unlabelled editable area without what is typed there', async ({
  context,
  extensionId,
  llm,
}) => {
  llm.setPage('/note', '<title>Note</title><div contenteditable="true">half a draft</div>');
  const { site, panel } = await setUpAgent(context, extensionId, llm, { path: '/note' });
  await panel.getByRole('button', { name: 'Record a shortcut' }).click();
  await expect(panel.getByText('Recording your steps')).toBeVisible();
  await site.bringToFront();
  await site.locator('div[contenteditable]').click();
  await site.keyboard.press('Enter');
  await panel.bringToFront();
  await panel.getByRole('button', { name: 'Stop recording' }).click();

  const prompt = panel.getByLabel('Steps for the model');
  await expect(prompt).toHaveValue(/Press Enter in the field\./);
  await expect(prompt).not.toHaveValue(/half a draft/);
});

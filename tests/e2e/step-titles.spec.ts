// What a step is called, in the step list, to a screen reader and in a GIF.
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { openHistory, send, setUpAgent } from './agent-helpers.ts';
import { expect, test } from './fixtures.ts';

const form = readFileSync(new URL('../fixtures/form.html', import.meta.url), 'utf8');

test('a step tells a screen reader how it went', async ({ context, extensionId, llm }) => {
  llm.setPage('/form', form);
  const { panel } = await setUpAgent(context, extensionId, llm, { path: '/form' });
  llm.enqueue(
    { toolCalls: [{ name: 'read_page', arguments: {} }] },
    { toolCalls: [{ name: 'click', arguments: { ref: 'e99' } }] },
    { toolCalls: [{ name: 'click', arguments: { ref: 'e5' } }] },
  );
  await send(panel, 'Save the order.');

  // The second click waits for approval, so its step stays running.
  await expect(panel.getByRole('alertdialog', { name: 'Approve this action?' })).toBeVisible();
  const steps = panel.getByRole('list', { name: 'Steps' }).getByRole('button');
  await expect(steps).toHaveCount(3);
  // The browser puts a space between the parts of a row, the comma's included.
  await expect(steps.nth(0)).toHaveAccessibleName(/^Read the page .+, done$/);
  await expect(steps.nth(1)).toHaveAccessibleName(/^Click ?, failed\b/);
  await expect(steps.nth(2)).toHaveAccessibleName(/^Click ?, working$/);
});

test('a step that Stop cut off says so, also after a reload and from the history', async ({
  context,
  extensionId,
  llm,
}) => {
  llm.setPage('/form', form);
  const { panel } = await setUpAgent(context, extensionId, llm, { path: '/form' });
  // A file that never arrives, so the step that downloads it is still running at Stop.
  const silent = createServer(() => undefined);
  await new Promise<void>((resolve) => silent.listen(0, '127.0.0.1', resolve));
  const { port } = silent.address() as AddressInfo;
  llm.enqueue(
    { toolCalls: [{ name: 'read_page', arguments: {} }] },
    {
      toolCalls: [
        { name: 'upload_file', arguments: { ref: 'e1', url: `http://127.0.0.1:${port}/a.csv` } },
      ],
    },
  );
  await send(panel, 'Upload the report.');
  const steps = panel.getByRole('list', { name: 'Steps' }).getByRole('button');
  await expect(steps.nth(1)).toHaveAccessibleName(/^Upload ?, working$/);

  await panel.getByRole('button', { name: 'Stop' }).click();
  await expect(panel.getByText('Stopped.', { exact: true })).toBeVisible();
  await expect(steps.nth(0)).toHaveAccessibleName(/^Read the page .+, done$/);
  await expect(steps.nth(1)).toHaveAccessibleName(/^Upload ?, stopped$/);
  silent.closeAllConnections();
  silent.close();

  await panel.reload();
  await expect(steps.nth(1)).toHaveAccessibleName(/^Upload ?, stopped$/);

  await panel.getByRole('button', { name: 'New chat' }).click();
  await expect(steps).toHaveCount(0);
  const history = await openHistory(panel);
  await history.getByRole('button', { name: /^Upload the report/ }).click();
  await expect(steps.nth(1)).toHaveAccessibleName(/^Upload ?, stopped$/);
});

test('the hidden words of a long step list do not make the panel scroll', async ({
  context,
  extensionId,
  llm,
}) => {
  llm.setPage('/form', form);
  const { panel } = await setUpAgent(context, extensionId, llm, { path: '/form' });
  await panel.setViewportSize({ width: 360, height: 400 });
  llm.enqueue(
    { toolCalls: Array.from({ length: 16 }, () => ({ name: 'read_page', arguments: {} })) },
    { content: 'Read it.' },
  );
  await send(panel, 'Read the page many times.');
  await expect(panel.getByText('Read it.')).toBeVisible();

  const overflow = (selector: string) =>
    panel.locator(selector).evaluate((el) => el.scrollHeight - el.clientHeight);
  // The conversation scrolls inside the panel. The panel itself never does.
  expect(await overflow('.messages')).toBeGreaterThan(0);
  expect(await overflow('html')).toBe(0);
});

test('a recording captions each frame with the title of the step', async ({
  context,
  extensionId,
  llm,
}) => {
  llm.setPage('/form', form);
  const { panel } = await setUpAgent(context, extensionId, llm, {
    path: '/form',
    permissions: { sites: { '127.0.0.1': 'allow' } },
  });

  // The captions end up as pixels, so note the text as the worker draws it.
  const [worker] = context.serviceWorkers();
  if (!worker) throw new Error('The extension has no service worker');
  await worker.evaluate(() => {
    const captions: string[] = [];
    Object.assign(globalThis, { captions });
    const proto = OffscreenCanvasRenderingContext2D.prototype;
    const draw = Object.getOwnPropertyDescriptor(proto, 'fillText')?.value as typeof proto.fillText;
    proto.fillText = function (text, ...rest) {
      captions.push(text);
      draw.call(this, text, ...rest);
    };
  });

  llm.enqueue(
    { toolCalls: [{ name: 'gif_recording', arguments: { action: 'start' } }] },
    { toolCalls: [{ name: 'read_page', arguments: {} }] },
    { toolCalls: [{ name: 'form_input', arguments: { ref: 'e2', value: 'Large' } }] },
    { toolCalls: [{ name: 'gif_recording', arguments: { action: 'stop' } }] },
    { content: 'Recorded.' },
  );
  await send(panel, 'Record yourself choosing the large size.');
  await expect(panel.getByText('Recorded.')).toBeVisible();

  const captions = await worker.evaluate(
    () => (globalThis as unknown as { captions: string[] }).captions,
  );
  expect(captions).toEqual([
    'Start',
    expect.stringMatching(/^Read the page /),
    expect.stringMatching(/^Set field /),
    'Done',
  ]);
});

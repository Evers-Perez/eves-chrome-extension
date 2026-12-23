// What the icons do in a real browser: which marks move, and where the icons
// sit. The rules are in docs/design/icons.md.
import type { Locator, Page } from '@playwright/test';
import { send, setUpAgent } from './agent-helpers.ts';
import { expect, test } from './fixtures.ts';

const PAGE = '<!doctype html><title>Page</title><button>Save</button>';

/** The names of the animations running in the conversation. */
function moving(panel: Page): Promise<string[]> {
  return panel.locator('.messages').evaluate((el) =>
    el
      .getAnimations({ subtree: true })
      .filter((a) => a.playState === 'running')
      .map((a) => (a as CSSAnimation).animationName),
  );
}

/** How far the icon's centre is from the centre of `around`, in pixels. */
async function offCentre(icon: Locator, around: Locator) {
  const [a, b] = [await icon.boundingBox(), await around.boundingBox()];
  if (!a || !b) throw new Error('The icon is not on the page');
  return {
    x: Math.abs(a.x + a.width / 2 - (b.x + b.width / 2)),
    y: Math.abs(a.y + a.height / 2 - (b.y + b.height / 2)),
  };
}

test('the mark of a running step turns only while the reply streams', async ({
  context,
  extensionId,
  llm,
}) => {
  llm.setPage('/page', PAGE);
  const { panel } = await setUpAgent(context, extensionId, llm, { path: '/page' });
  await panel.emulateMedia({ reducedMotion: 'no-preference' });
  llm.enqueue(
    { toolCalls: [{ name: 'read_page', arguments: {} }] },
    { toolCalls: [{ name: 'click', arguments: { ref: 'e1' } }] },
  );
  await send(panel, 'Save it.');

  // The click waits for approval, so its step stays running.
  await expect(panel.getByRole('alertdialog', { name: 'Approve this action?' })).toBeVisible();
  await expect.poll(() => moving(panel)).toContain('step-spin');

  await panel.emulateMedia({ reducedMotion: 'reduce' });
  await expect.poll(() => moving(panel)).toEqual([]);

  // A stopped task leaves its last step unfinished. The mark stands still.
  await panel.emulateMedia({ reducedMotion: 'no-preference' });
  await expect.poll(() => moving(panel)).toContain('step-spin');
  await panel.getByRole('button', { name: 'Stop' }).click();
  await expect(panel.getByText('Stopped.')).toBeVisible();
  await expect(panel.locator('.step.running')).toHaveCount(1);
  await expect.poll(() => moving(panel)).toEqual([]);
});

test('the waiting dots and the thinking label stand still under reduced motion', async ({
  context,
  extensionId,
  llm,
}) => {
  llm.setPage('/page', PAGE);
  const { panel } = await setUpAgent(context, extensionId, llm, { path: '/page', mode: 'chat' });
  llm.enqueue({ reasoning: 'Otters and more otters.', chunkDelayMs: 3000 });
  await send(panel, 'Think.');

  for (const waiting of [panel.getByLabel('Waiting for the model'), panel.getByText('Thinking…')]) {
    await panel.emulateMedia({ reducedMotion: 'no-preference' });
    await expect(waiting).toBeVisible();
    await expect.poll(() => moving(panel)).toEqual(['pulse']);
    await panel.emulateMedia({ reducedMotion: 'reduce' });
    await expect.poll(() => moving(panel)).toEqual([]);
    await expect(waiting).toBeVisible();
  }
});

test('icons sit on the centre of their button or row', async ({ context, extensionId, llm }) => {
  llm.setPage('/page', PAGE);
  const { panel } = await setUpAgent(context, extensionId, llm, { path: '/page', mode: 'chat' });
  await panel
    .getByLabel('Files to attach')
    .setInputFiles({ name: 'notes.md', mimeType: 'text/markdown', buffer: Buffer.from('Slate') });

  const button = (name: string) => panel.getByRole('button', { name });
  for (const name of ['Attach files', 'Send', 'Remove notes.md']) {
    const { x, y } = await offCentre(button(name).locator('svg'), button(name));
    expect(x, name).toBeLessThanOrEqual(0.5);
    expect(y, name).toBeLessThanOrEqual(0.5);
  }

  // Thinking first, then a long answer that leaves time to look at Stop.
  llm.enqueue({ reasoning: 'Otters.', content: 'word '.repeat(200), chunkDelayMs: 50 });
  await send(panel, 'Write a lot');
  const stop = await offCentre(button('Stop').locator('svg'), button('Stop'));
  expect(stop.x).toBeLessThanOrEqual(0.5);
  expect(stop.y).toBeLessThanOrEqual(0.5);

  const toggle = panel.getByRole('button', { name: /^Thinking( · \d+ s)?$/ });
  await expect(toggle).toBeVisible();
  expect((await offCentre(toggle.locator('svg'), toggle)).y).toBeLessThanOrEqual(1);
  await button('Stop').click();
});

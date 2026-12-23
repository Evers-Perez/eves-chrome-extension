// The panel at Chrome's narrowest side panel width. The layout it checks is
// "The narrow header" in docs/design/icons.md.
import type { BrowserContext, Locator, Page } from '@playwright/test';
import type { MockLlmServer } from '../mock-llm/server.ts';
import { send, setUpAgent } from './agent-helpers.ts';
import { expect, test } from './fixtures.ts';

const LONG_MODEL = 'hf.co/unsloth/Qwen3-30B-A3B-Instruct-GGUF:Q4_K_M';
const REPLY = `Run this:\n\n\`\`\`shell\n${'npm run a-long-script-name -- '.repeat(8)}\n\`\`\``;
const HEADER_BUTTONS = ['New chat', 'Saved files', 'History', 'Settings'];

/** The panel with a long model name and a conversation, `width` pixels wide. */
async function openPanel(
  context: BrowserContext,
  extensionId: string,
  llm: MockLlmServer,
  options: { width: number; mode: 'chat' | 'browse'; colorScheme?: 'light' | 'dark' },
): Promise<Page> {
  llm.setPage('/page', '<!doctype html><title>Page</title><h1>Page</h1>');
  const { panel } = await setUpAgent(context, extensionId, llm, {
    path: '/page',
    model: LONG_MODEL,
    mode: options.mode,
  });
  await panel.emulateMedia({ colorScheme: options.colorScheme ?? 'light' });
  await panel.setViewportSize({ width: options.width, height: 640 });
  llm.enqueue({ content: REPLY });
  await send(panel, 'How do I run it?');
  await expect(panel.locator('pre')).toBeVisible();
  // Send takes the place of Stop once the reply is done.
  await expect(panel.getByRole('button', { name: 'Send' })).toBeVisible();
  return panel;
}

function headerControls(panel: Page) {
  const header = panel.locator('.panel-header');
  return {
    picker: header.getByRole('combobox', { name: 'Model' }),
    modes: ['Chat', 'Browse'].map((name) => header.getByRole('radio', { name, exact: true })),
    buttons: HEADER_BUTTONS.map((name) => header.getByRole('button', { name, exact: true })),
  };
}

async function box(control: Locator) {
  const rect = await control.boundingBox();
  if (!rect) throw new Error(`${String(control)} is not on the page`);
  return { ...rect, right: rect.x + rect.width, bottom: rect.y + rect.height };
}

/** Nothing scrolls sideways, and every header control is whole and can be used. */
async function expectHeaderFits(panel: Page, width: number) {
  const page = await panel.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
  }));
  expect(page.clientWidth).toBe(width);
  expect(page.scrollWidth).toBeLessThanOrEqual(page.clientWidth);

  const { picker, modes, buttons } = headerControls(panel);
  for (const control of [picker, ...modes, ...buttons]) {
    await expect(control).toBeInViewport({ ratio: 1 });
    // A trial click fails when something else covers the control.
    await control.click({ trial: true });
  }
  await expect(picker).toHaveCSS('text-overflow', 'ellipsis');

  const rects = await Promise.all(buttons.map(box));
  for (const rect of rects) {
    expect(rect).toMatchObject({ width: 32, height: 32, y: rects[0]?.y });
  }
}

for (const mode of ['chat', 'browse'] as const) {
  for (const colorScheme of ['light', 'dark'] as const) {
    test(`the panel fits at 320 px in ${mode} mode, ${colorScheme}`, async ({
      context,
      extensionId,
      llm,
    }) => {
      const panel = await openPanel(context, extensionId, llm, { width: 320, mode, colorScheme });
      await expectHeaderFits(panel, 320);

      // The model picker has a row to itself, above the switch and the buttons.
      const { picker, modes, buttons } = headerControls(panel);
      const { bottom } = await box(picker);
      for (const control of [...modes, ...buttons]) {
        expect((await box(control)).y).toBeGreaterThanOrEqual(bottom);
      }
    });
  }
}

test('the header stays on one row just above its breakpoint', async ({
  context,
  extensionId,
  llm,
}) => {
  const panel = await openPanel(context, extensionId, llm, { width: 381, mode: 'chat' });
  await expectHeaderFits(panel, 381);

  const { picker, modes, buttons } = headerControls(panel);
  const rects = await Promise.all([picker, ...modes, ...buttons].map(box));
  const lowestTop = Math.max(...rects.map((r) => r.y));
  const highestBottom = Math.min(...rects.map((r) => r.bottom));
  expect(lowestTop).toBeLessThan(highestBottom);
});

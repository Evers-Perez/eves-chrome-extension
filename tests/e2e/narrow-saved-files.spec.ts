// The Saved files list at Chrome's narrowest side panel width, and how the
// button of a pinned file looks.
import type { BrowserContext, Page } from '@playwright/test';
import type { MockLlmServer } from '../mock-llm/server.ts';
import { setUpAgent } from './agent-helpers.ts';
import { expect, test } from './fixtures.ts';

const WIDTH = 320;
// One long word: nothing in it lets a line break.
const LONG_NAME = `${'q'.repeat(56)}.txt`;
const HINT =
  "Type @ in a message to attach a file, or pin it so the model can read it when it's relevant.";

async function openSavedFiles(context: BrowserContext, extensionId: string, llm: MockLlmServer) {
  llm.setPage('/page', '<!doctype html><title>Page</title><h1>Page</h1>');
  const { panel } = await setUpAgent(context, extensionId, llm, { path: '/page', mode: 'chat' });
  await panel.setViewportSize({ width: WIDTH, height: 720 });
  await panel.getByRole('button', { name: 'Saved files', exact: true }).click();
  const view = panel.getByRole('region', { name: 'Saved files', exact: true });
  const add = (buffer: Buffer) =>
    view
      .getByLabel('Files to add')
      .setInputFiles([{ name: LONG_NAME, mimeType: 'text/plain', buffer }]);
  return { panel, view, add };
}

/** Nothing in the view passes the panel's right edge or makes it scroll sideways. */
async function expectInsidePanel(panel: Page) {
  const { scrolling, outside } = await panel.evaluate((width) => {
    const files = document.querySelector('.saved-files');
    const scrollers = [document.documentElement, files?.closest('.panel-view-body')];
    return {
      scrolling: scrollers.filter((el) => !el || el.scrollWidth > width).length,
      outside: [...(files?.querySelectorAll('*') ?? [])]
        .filter((el) => el.getBoundingClientRect().right > width)
        .map((el) => el.outerHTML.slice(0, 80)),
    };
  }, WIDTH);
  expect(outside).toEqual([]);
  expect(scrolling).toBe(0);
}

test('a long file name leaves the saved files inside a 320 px panel', async ({
  context,
  extensionId,
  llm,
}) => {
  expect(LONG_NAME).toHaveLength(60);
  const { panel, view, add } = await openSavedFiles(context, extensionId, llm);
  await expect(view.getByText(HINT)).toBeVisible();
  await expectInsidePanel(panel);

  await add(Buffer.from('x'.repeat(150_000)));
  await view.getByRole('button', { name: `Pin ${LONG_NAME}`, exact: true }).click();
  await expect(view.getByText(/ · added .* · pinned$/)).toBeVisible();
  await expect(view.getByText(HINT)).toBeVisible();
  await expectInsidePanel(panel);
  const name = await view
    .locator('.saved-file-name')
    .evaluate((el) => ({ full: el.scrollWidth, shown: el.clientWidth }));
  expect(name.shown).toBeGreaterThan(0);
  expect(name.full).toBeGreaterThan(name.shown);

  await view.getByRole('button', { name: `Rename ${LONG_NAME}` }).click();
  await expect(view.getByLabel(`New name for ${LONG_NAME}`)).toBeVisible();
  await expectInsidePanel(panel);
});

test('an error about a file with a long name stays inside a 320 px panel', async ({
  context,
  extensionId,
  llm,
}) => {
  const { panel, view, add } = await openSavedFiles(context, extensionId, llm);
  await add(Buffer.alloc(8));
  await expect(view.getByRole('alert')).toHaveText(`${LONG_NAME} doesn't look like a text file.`);
  await expectInsidePanel(panel);
});

// --accent-soft and --accent of each theme, from src/ui/base.css.
for (const { theme, background, border } of [
  { theme: 'light', background: 'rgb(227, 236, 217)', border: 'rgb(13, 90, 55)' },
  { theme: 'dark', background: 'rgb(21, 81, 58)', border: 'rgb(243, 217, 160)' },
] as const) {
  test(`the button of a pinned file is filled in the ${theme} theme`, async ({
    context,
    extensionId,
    llm,
  }) => {
    const { panel, view, add } = await openSavedFiles(context, extensionId, llm);
    await panel.emulateMedia({ colorScheme: theme });
    await add(Buffer.from('Otters.'));
    const pin = view.getByRole('button', { name: `Pin ${LONG_NAME}`, exact: true });
    await panel.mouse.move(0, 0);
    await expect(pin).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');

    await pin.click();
    const unpin = view.getByRole('button', { name: `Unpin ${LONG_NAME}`, exact: true });
    const expectFilled = async () => {
      await expect(unpin).toHaveCSS('background-color', background);
      await expect(unpin).toHaveCSS('border-top-color', border);
      await expect(unpin).toHaveCSS('font-weight', '600');
    };
    await unpin.hover();
    await expectFilled();
    await panel.mouse.move(0, 0);
    await expectFilled();
  });
}

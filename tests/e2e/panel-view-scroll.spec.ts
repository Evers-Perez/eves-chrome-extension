// The page behind a view, such as History, stays still while the view opens.
import type { BrowserContext, Page } from '@playwright/test';
import type { MockLlmServer } from '../mock-llm/server.ts';
import { setUpAgent } from './agent-helpers.ts';
import { expect, test } from './fixtures.ts';

const VIEWS = [
  { title: 'Saved files', name: /files$/i },
  { title: 'History', name: /^history$/i },
];

async function openPanel(
  context: BrowserContext,
  extensionId: string,
  llm: MockLlmServer,
  size: { width: number; height: number },
): Promise<Page> {
  llm.setPage('/page', '<!doctype html><title>Page</title><h1>Page</h1>');
  const { panel } = await setUpAgent(context, extensionId, llm, { path: '/page', mode: 'chat' });
  await panel.setViewportSize(size);
  await panel.bringToFront();
  return panel;
}

const opener = (panel: Page, name: RegExp) =>
  panel.locator('.panel-header').getByRole('button', { name });

/** Presses the view's button and reads the page on every frame until the view is in place. */
async function framesWhileOpening(panel: Page, name: RegExp) {
  return opener(panel, name).evaluate(async (button: HTMLElement) => {
    const page = document.scrollingElement ?? document.documentElement;
    const frames: {
      scrollTop: number;
      roomToScroll: number;
      viewTop: number;
      animating: boolean;
    }[] = [];
    const nextFrame = () => new Promise(requestAnimationFrame);
    button.click();
    do {
      await nextFrame();
      const view = document.querySelector('.panel-view');
      frames.push({
        scrollTop: page.scrollTop,
        // Any room shows a scrollbar, which narrows the panel where
        // scrollbars take up space. The test browser hides them.
        roomToScroll: page.scrollHeight - page.clientHeight,
        viewTop: view?.getBoundingClientRect().top ?? 0,
        animating: view?.getAnimations().some((a) => a.playState !== 'finished') ?? true,
      });
    } while (frames.at(-1)?.animating);
    return frames;
  });
}

for (const width of [320, 400]) {
  for (const { title, name } of VIEWS) {
    test(`the page stays still while ${title} opens at ${width} px`, async ({
      context,
      extensionId,
      llm,
    }) => {
      const panel = await openPanel(context, extensionId, llm, { width, height: 640 });
      const frames = await framesWhileOpening(panel, name);

      expect(frames.map((f) => f.scrollTop)).toEqual(frames.map(() => 0));
      expect(frames.map((f) => f.roomToScroll)).toEqual(frames.map(() => 0));
      // The view itself still slides up into place.
      expect(frames[0]?.viewTop).toBeGreaterThan((frames.at(-1)?.viewTop ?? 0) + 1);

      const view = panel.getByRole('region', { name });
      await expect(view).toBeFocused();
      await panel.keyboard.press('Tab');
      await expect(view.getByRole('button').first()).toBeFocused();
    });
  }
}

test('a view opens in place and takes focus under reduced motion', async ({
  context,
  extensionId,
  llm,
}) => {
  const panel = await openPanel(context, extensionId, llm, { width: 320, height: 640 });
  await panel.emulateMedia({ reducedMotion: 'reduce' });
  for (const { name } of VIEWS) {
    const frames = await framesWhileOpening(panel, name);
    expect(frames).toHaveLength(1);
    expect(frames[0]).toMatchObject({ scrollTop: 0, roomToScroll: 0, animating: false });
    await expect(panel.getByRole('region', { name })).toBeFocused();
  }
});

test('a panel too short for the composer still scrolls to it after a view closes', async ({
  context,
  extensionId,
  llm,
}) => {
  const panel = await openPanel(context, extensionId, llm, { width: 320, height: 150 });
  const send = panel.getByRole('button', { name: 'Send' });
  await expect(send).not.toBeInViewport({ ratio: 1 });

  await framesWhileOpening(panel, /^history$/i);
  await panel.keyboard.press('Escape');
  await expect(panel.getByRole('region', { name: /^history$/i })).toBeHidden();
  await send.scrollIntoViewIfNeeded();
  await expect(send).toBeInViewport({ ratio: 1 });
});

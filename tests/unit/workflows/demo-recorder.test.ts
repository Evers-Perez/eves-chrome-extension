import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import { DEMO_START, listenForDemos } from '../../../src/workflows/demo-recorder.ts';

beforeEach(() => {
  fakeBrowser.reset();
  listenForDemos();
});

/** What the panel gets back when the person presses the record button. */
function pressRecord(tabId: number): Promise<unknown> {
  return new Promise((resolve) => {
    void fakeBrowser.runtime.onMessage.trigger(
      { type: DEMO_START, tabId },
      { id: fakeBrowser.runtime.id, url: fakeBrowser.runtime.getURL('/sidepanel.html') },
      resolve,
    );
  });
}

describe('when a recording cannot start', () => {
  it('says where to start on a page that is not a website', async () => {
    const tab = await fakeBrowser.tabs.create({ url: 'chrome://extensions' });
    expect(await pressRecord(tab.id ?? -1)).toEqual({
      ok: false,
      error: 'Open the website where the shortcut starts, then press Record a shortcut.',
    });
  });

  it('says what Eves could not do when the browser throws', async () => {
    const tab = await fakeBrowser.tabs.create({ url: 'https://example.com/' });
    vi.spyOn(fakeBrowser.storage.session, 'set').mockRejectedValue(new Error('Quota exceeded.'));
    expect(await pressRecord(tab.id ?? -1)).toEqual({
      ok: false,
      error: "Eves couldn't start recording. Try again. (Quota exceeded.)",
    });
  });
});

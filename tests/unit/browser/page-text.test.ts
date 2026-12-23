import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Browser } from 'wxt/browser';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import { PageReadError, readPage, toPageContext } from '../../../src/browser/page-text.ts';

const base = { title: 'T', url: 'https://x.test/', selection: '' };

describe('toPageContext', () => {
  it('keeps text within the budget', () => {
    expect(toPageContext({ ...base, text: 'short' }, 100)).toEqual({
      title: 'T',
      url: 'https://x.test/',
      text: 'short',
      truncated: false,
    });
  });

  it('cuts text over the budget and says so', () => {
    const ctx = toPageContext({ ...base, text: 'x'.repeat(50) }, 10);
    expect(ctx.text).toHaveLength(10);
    expect(ctx.truncated).toBe(true);
  });

  it('puts the selection first', () => {
    const ctx = toPageContext({ ...base, text: 'page body', selection: 'chosen' }, 1000);
    expect(ctx.text).toBe('Selected by the user:\nchosen\n\nFull page:\npage body');
  });
});

// The texts are in docs/design/copy-deck-panel.md.
describe('a page that cannot be read', () => {
  beforeEach(() => {
    fakeBrowser.reset();
  });

  const script = () => vi.spyOn(fakeBrowser.scripting, 'executeScript');

  /** What the person reads when the page at this address can't be read. */
  async function errorFor(url: string): Promise<string> {
    const tab = { id: 1, url } as Browser.tabs.Tab;
    const err: unknown = await readPage(tab, 1000).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(PageReadError);
    return (err as PageReadError).message;
  }

  it('asks for a website on a page that is not one', async () => {
    expect(await errorFor('chrome://extensions/')).toBe(
      "Eves can't read this page. Open a website and try again.",
    );
  });

  it("gives the browser's reason in parentheses when the page refuses the script", async () => {
    script().mockRejectedValue(new Error('The extensions gallery cannot be scripted.'));
    expect(await errorFor('https://example.com/')).toBe(
      "Eves couldn't read this page. Try again. (The extensions gallery cannot be scripted.)",
    );
  });

  it.each([undefined, new Error('')])(
    'leaves the parentheses out when the browser gives no reason (%o)',
    async (thrown) => {
      script().mockRejectedValue(thrown);
      expect(await errorFor('https://example.com/')).toBe(
        "Eves couldn't read this page. Try again.",
      );
    },
  );

  it('says when the page has no text', async () => {
    // `executeScript` is overloaded, and the type of the spy is the callback form's.
    script().mockResolvedValue([{ documentId: 'd', frameId: 0 }] as never);
    expect(await errorFor('https://example.com/')).toBe('Eves found no text on this page.');
  });
});

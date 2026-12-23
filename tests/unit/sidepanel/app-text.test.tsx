// @vitest-environment jsdom
// The text of the panel around the conversation, from docs/design/copy-deck-panel.md.
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Browser } from 'wxt/browser';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import { PageReadError, readPage } from '../../../src/browser/page-text.ts';
import { App } from '../../../src/entrypoints/sidepanel/App.tsx';
import { updateSettings, type PanelMode } from '../../../src/storage/settings.ts';
import { DEFAULT_SESSION, saveSession } from '../../../src/storage/tab-sessions.ts';
import type { DemoStep } from '../../../src/workflows/demo.ts';
import { demoItem } from '../../../src/workflows/demo-recorder.ts';

/** Renders the panel, connected to a server that answers nothing. */
async function openPanel(mode: PanelMode) {
  await updateSettings({ server: { baseUrl: 'http://localhost:1', model: 'mock' }, mode });
  render(<App />);
  await screen.findByRole('radiogroup', { name: 'Mode' });
}

/** The tabs the panel finds when it looks for the page to read. */
function openTabs(...tabs: Browser.tabs.Tab[]) {
  // `query` is overloaded, and the type of the spy is the callback form's.
  vi.spyOn(fakeBrowser.tabs, 'query').mockResolvedValue(tabs as never);
}

beforeEach(() => {
  fakeBrowser.reset();
  vi.stubGlobal('fetch', () => Promise.reject(new Error('offline')));
  // jsdom has no layout, so nothing in it changes size.
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe = vi.fn();
      disconnect = vi.fn();
    },
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('the header', () => {
  it('gives the folder button and the view it opens one name', async () => {
    await openPanel('chat');
    const button = screen.getByRole('button', { name: 'Saved files' });
    expect(button.title).toBe('Saved files');
    fireEvent.click(button);
    const view = screen.getByRole('region', { name: 'Saved files' });
    expect(within(view).getByRole('heading', { name: 'Saved files' })).toBeTruthy();
  });

  it('says that Eves is the one who acts in Browse', async () => {
    await openPanel('chat');
    expect(screen.getByRole('radio', { name: 'Browse' }).title).toBe(
      'Let Eves read and navigate pages to do a task',
    );
  });
});

describe('Browse, before the first task', () => {
  const emptyState = () => screen.getByText(/^Give Eves a task\./).textContent;

  it('says Eves asks first with the switch on Ask', async () => {
    await openPanel('browse');
    expect(emptyState()).toBe(
      "Give Eves a task. It asks before acting on sites you haven't allowed.",
    );
    expect(screen.getByRole('radio', { name: 'Ask' }).title).toBe(
      "Ask before clicking, typing or pressing keys on sites you haven't allowed",
    );
  });

  it('says Eves acts without asking with the switch on Auto', async () => {
    await updateSettings({ permissions: { defaultPolicy: 'allow' } });
    await openPanel('browse');
    expect(emptyState()).toBe("Give Eves a task. It acts without asking on sites you haven't set.");
    expect(screen.getByRole('radio', { name: 'Auto' }).title).toBe(
      "Act without asking on sites you haven't set. Blocked sites stay blocked, and Eves still asks when it notices a step that enters a password, uploads a file or clicks a button that says buy, delete or send, if that setting is on.",
    );
  });
});

describe('the page chip', () => {
  const chip = (name: string) => screen.findByRole('button', { name });

  it('says what it does and which page it is about', async () => {
    await openPanel('chat');
    openTabs({ id: 1, url: 'https://example.com/', title: 'Otters' } as Browser.tabs.Tab);
    const off = await chip('Ask about this page');
    expect(off.ariaPressed).toBe('false');
    fireEvent.click(off);
    const on = await chip('Ask about this page: Otters');
    expect(on.ariaPressed).toBe('true');
    expect(on.title).toBe('Otters');
    expect(on.textContent.trim()).toBe('Otters');
  });

  it('keeps its name for a page without a title', async () => {
    await openPanel('chat');
    openTabs();
    fireEvent.click(await chip('Ask about this page'));
    expect((await screen.findByText('This page')).getAttribute('aria-label')).toBe(
      'Ask about this page',
    );
  });
});

describe('around the message box', () => {
  it('invites a question in Chat and a task in Browse', async () => {
    await openPanel('chat');
    const box = screen.getByRole<HTMLTextAreaElement>('textbox', { name: 'Message' });
    expect(box.placeholder).toBe('Ask Eves');
    fireEvent.click(screen.getByRole('radio', { name: 'Browse' }));
    await waitFor(() => {
      expect(box.placeholder).toBe('What should Eves do?');
    });
  });

  it('counts the steps of a recording in words', async () => {
    await openPanel('browse');
    expect(screen.getByRole('button', { name: 'Record a shortcut' })).toBeTruthy();
    const click: DemoStep = { kind: 'click', target: { role: 'button', name: 'Next' } };
    const record = (clicks: number) =>
      demoItem.setValue({
        tabId: 1,
        title: 'Shop',
        // The first step is the page the recording started on.
        steps: [
          { kind: 'navigate', url: 'https://example.com/' },
          ...Array.from({ length: clicks }, () => click),
        ],
      });
    for (const [clicks, text] of [
      [0, '0 steps so far.'],
      [1, '1 step so far.'],
      [2, '2 steps so far.'],
    ] as const) {
      await record(clicks);
      await screen.findByText(`Recording your steps in “Shop”. ${text}`);
    }
  });

  it('warns when the files and the chat are over the context budget', async () => {
    await updateSettings({ agent: { contextBudget: 8000 } });
    await saveSession(DEFAULT_SESSION, {
      conversationId: 'c1',
      writer: 'test',
      turns: [{ id: 'u1', role: 'user', text: 'word '.repeat(8000) }],
    });
    await openPanel('chat');
    fireEvent.change(screen.getByLabelText('Files to attach'), {
      target: { files: [new File(['Otters.'], 'notes.txt', { type: 'text/plain' })] },
    });
    const notice = await screen.findByText(/^With these files/);
    expect(notice.textContent).toMatch(
      /^With these files, this chat comes to about \d+K tokens, over the 8K context budget\. The server may drop the start of the chat\. Start a new chat to avoid that\.$/,
    );
  });
});

describe('a page that cannot be read', () => {
  const summarize = async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Summarize this page' }));
    return (await screen.findByRole('alert')).textContent;
  };

  it('puts a bare exception in parentheses after what to do', async () => {
    await openPanel('chat');
    vi.spyOn(fakeBrowser.tabs, 'query').mockRejectedValue(new TypeError('Tabs are gone'));
    expect(await summarize()).toBe("Eves couldn't read this page. Try again. (Tabs are gone)");
  });

  it('says to open a page when there is none', async () => {
    await openPanel('chat');
    openTabs();
    expect(await summarize()).toBe("There's no web page to read. Open one and try again.");
  });

  it('shows the text of a page read error as it is', async () => {
    await openPanel('chat');
    const tab = { id: 1, url: 'chrome://extensions/' } as Browser.tabs.Tab;
    openTabs(tab);
    const error: unknown = await readPage(tab, 1000).catch((err: unknown) => err);
    expect(error).toBeInstanceOf(PageReadError);
    expect(await summarize()).toBe((error as PageReadError).message);
  });
});

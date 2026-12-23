// What a step shows beside its title (the summary, for the person) and what the
// model gets back (the text). Each test checks both, so that a change to one
// can't leak into the other.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import { _startLogForTest, recordEvent } from '../../../src/browser/devtools-log.ts';
import { batch } from '../../../src/tools/batch.ts';
import { readConsole, readNetwork } from '../../../src/tools/devtools.ts';
import { find } from '../../../src/tools/find.ts';
import { getPageText } from '../../../src/tools/get-page-text.ts';
import { gifRecording } from '../../../src/tools/gif.ts';
import { navigate } from '../../../src/tools/navigate.ts';
import { proposePlan } from '../../../src/tools/propose-plan.ts';
import { readPage } from '../../../src/tools/read-page.ts';
import { screenshot, zoom } from '../../../src/tools/screenshot.ts';
import { scroll } from '../../../src/tools/scroll.ts';
import { switchTab, tabsContext, tabsCreate } from '../../../src/tools/tabs.ts';
import { ToolError, type AgentTabs, type ToolContext } from '../../../src/tools/types.ts';

// Drawing a screenshot needs a real canvas, which the unit tests don't have.
vi.mock('../../../src/browser/capture.ts', () => ({
  screenshot: () =>
    Promise.resolve({ dataUrl: 'data:image/jpeg;base64,AA', width: 1024, height: 640 }),
  zoom: () => Promise.resolve({ dataUrl: 'data:image/jpeg;base64,BB', width: 400, height: 200 }),
}));

const TAB = 7;
const PAGE = 'https://shop.test/rocks';

type AgentTab = Awaited<ReturnType<AgentTabs['list']>>[number];

function context(extra: Partial<ToolContext> = {}, list: AgentTab[] = []): ToolContext {
  return {
    tabs: {
      currentTabId: TAB,
      list: () => Promise.resolve(list),
      create: () => Promise.resolve(9),
      switchTo: () => Promise.resolve(),
    },
    signal: new AbortController().signal,
    vision: true,
    authorize: () => Promise.resolve(),
    ...extra,
  };
}

/** The page answers the script a tool runs in it with this value. */
function pageAnswers(result: unknown): void {
  vi.spyOn(fakeBrowser.scripting, 'executeScript').mockResolvedValue([
    { documentId: 'd', frameId: 0, result },
  ] as never);
}

beforeEach(() => {
  fakeBrowser.reset();
  vi.spyOn(fakeBrowser.tabs, 'get').mockResolvedValue({ id: TAB, url: PAGE } as never);
});

describe('several actions', () => {
  const actions = (count: number) => Array.from({ length: count }, () => ({ tool: 'find' }));
  const runTool = () => Promise.resolve({ text: 'ok' });

  it('counts the actions that ran', async () => {
    expect(await batch.run({ actions: actions(1) }, context({ runTool }))).toEqual({
      text: '1. find: ok',
      summary: '1 action',
    });
    expect(await batch.run({ actions: actions(2) }, context({ runTool }))).toEqual({
      text: '1. find: ok\n2. find: ok',
      summary: '2 actions',
    });
  });

  it('names the action it stopped at', async () => {
    const failsSecond = vi
      .fn<NonNullable<ToolContext['runTool']>>()
      .mockResolvedValueOnce({ text: 'ok' })
      .mockRejectedValueOnce(new ToolError('No such element.'));
    expect(await batch.run({ actions: actions(3) }, context({ runTool: failsSecond }))).toEqual({
      text: '1. find: ok\n2. find failed: No such element.\nStopped; 1 action(s) not run.',
      summary: 'stopped at action 2',
    });
  });
});

describe('the console and the network', () => {
  const log = (text: string) => {
    recordEvent(TAB, 'Runtime.consoleAPICalled', {
      type: 'log',
      args: [{ type: 'string', value: text }],
    });
  };
  const request = (id: string) => {
    recordEvent(TAB, 'Network.requestWillBeSent', {
      requestId: id,
      request: { method: 'GET', url: `https://shop.test/${id}` },
    });
  };
  beforeEach(() => {
    _startLogForTest(TAB);
  });

  it('counts console messages', async () => {
    expect(await readConsole.run({}, context())).toEqual({
      text: '0 message(s).',
      summary: '0 messages',
    });
    log('one');
    expect(await readConsole.run({}, context())).toEqual({
      text: '1 message(s).\n[log] one',
      summary: '1 message',
    });
    log('two');
    // The summary counts all of them, also those the limit leaves out.
    expect(await readConsole.run({ limit: 1 }, context())).toEqual({
      text: '2 message(s), showing the last 1.\n[log] two',
      summary: '2 messages',
    });
  });

  it('counts network requests', async () => {
    request('a');
    expect(await readNetwork.run({}, context())).toEqual({
      text: '1 request(s).\nGET https://shop.test/a → pending',
      summary: '1 request',
    });
    request('b');
    expect(await readNetwork.run({}, context())).toEqual({
      text: '2 request(s).\nGET https://shop.test/a → pending\nGET https://shop.test/b → pending',
      summary: '2 requests',
    });
  });
});

describe('reading a page', () => {
  const map = (lines: string[], title = 'Rocks') => ({
    title,
    url: PAGE,
    lines,
    truncated: false,
    viewport: { width: 800, height: 600, scrollY: 0, pageHeight: 900 },
  });

  it('counts the matches of a find', async () => {
    pageAnswers(map(['[e1] button "Buy"', '[e2] link "Buy more"', '[e3] link "Help"']));
    expect(await find.run({ query: 'help' }, context())).toEqual({
      text: `Matches for "help" on ${PAGE}:\n[e3] link "Help"`,
      summary: '1 match',
    });
    expect((await find.run({ query: 'buy' }, context())).summary).toBe('2 matches');
    expect((await find.run({ query: 'refund' }, context())).summary).toBe('No matches');
  });

  it('counts the elements of the page, and names it by its title or its address', async () => {
    pageAnswers(map(['[e1] button "Buy"']));
    expect(await readPage.run({}, context())).toEqual({
      text: `Page: Rocks\nURL: ${PAGE}\nViewport 800x600, scrolled to 0 of 900\n\n[e1] button "Buy"`,
      summary: '1 element on Rocks',
    });
    pageAnswers(map(['[e1] button "Buy"', '[e2] link "Help"'], ''));
    expect((await readPage.run({}, context())).summary).toBe(`2 elements on ${PAGE}`);
  });

  it('counts the characters of the text', async () => {
    pageAnswers({ title: 'Rocks', url: PAGE, text: 'x' });
    expect(await getPageText.run({}, context())).toEqual({
      text: `Page: Rocks\nURL: ${PAGE}\n\nx`,
      summary: '1 character from Rocks',
    });
    pageAnswers({ title: '', url: PAGE, text: 'xyz' });
    expect((await getPageText.run({}, context())).summary).toBe(`3 characters from ${PAGE}`);
  });
});

describe('a plan', () => {
  it('counts the steps you approved', async () => {
    const ctx = context({ proposePlan: () => Promise.resolve() });
    expect(await proposePlan.run({ steps: ['Buy'], sites: ['shop.test'] }, ctx)).toEqual({
      text: 'The user approved the plan. You may act on: shop.test.',
      summary: '1 step approved',
    });
    expect((await proposePlan.run({ steps: ['Find', 'Buy'], sites: [] }, ctx)).summary).toBe(
      '2 steps approved',
    );
  });
});

describe('tabs', () => {
  const rocks = { id: TAB, title: 'Rocks', url: PAGE, current: true };
  const help = { id: 8, title: 'Help', url: 'https://shop.test/help', current: false };

  it('counts the tabs it lists', async () => {
    expect(await tabsContext.run({}, context({}, [rocks]))).toEqual({
      text: `Agent tabs (* = current):\n* tab 7: Rocks — ${PAGE}`,
      summary: '1 tab',
    });
    expect((await tabsContext.run({}, context({}, [rocks, help]))).summary).toBe('2 tabs');
  });

  it('names the tab it switched to', async () => {
    expect(await switchTab.run({ tabId: 8 }, context({}, [rocks, help]))).toEqual({
      text: 'Tab 8 is now current.',
      summary: 'Help',
    });
  });

  it('gives the address of a tab that has no title', async () => {
    const untitled = { ...help, title: '' };
    expect((await switchTab.run({ tabId: 8 }, context({}, [rocks, untitled]))).summary).toBe(
      'https://shop.test/help',
    );
  });

  it('adds nothing to the title when it opens a tab', async () => {
    expect(await tabsCreate.run({ url: '/help' }, context({}, [rocks]))).toEqual({
      text: 'Opened tab 9 at https://shop.test/help. It is now the current tab.',
    });
    expect(await tabsCreate.run({}, context({}, [rocks]))).toEqual({
      text: 'Opened tab 9. It is now the current tab.',
    });
  });
});

describe('going to a page', () => {
  /** The tab is on PAGE, and on this address once it has moved. */
  function movesTo(url: string): void {
    let now = PAGE;
    // Typed as never: the browser API's overloads also take a callback.
    const move = (() => {
      now = url;
      return Promise.resolve();
    }) as never;
    const getTab = (() =>
      Promise.resolve({ id: TAB, title: 'There', url: now, status: 'complete' })) as never;
    vi.spyOn(fakeBrowser.tabs, 'get').mockImplementation(getTab);
    vi.spyOn(fakeBrowser.tabs, 'update').mockImplementation(move);
    vi.spyOn(fakeBrowser.tabs, 'goBack').mockImplementation(move);
    vi.spyOn(fakeBrowser.tabs, 'goForward').mockImplementation(move);
  }
  const textFor = (url: string) =>
    `Now on: There\nURL: ${url}\nUse read_page or get_page_text to see it.`;

  it.each([
    ['https://shop.test/help', 'https://shop.test/help'],
    // The same address in the short forms a model may write.
    ['shop.test', 'https://shop.test/'],
    ['/help', 'https://shop.test/help'],
  ])('adds nothing to the title when %s loads', async (asked, loaded) => {
    movesTo(loaded);
    expect(await navigate.run({ url: asked }, context())).toEqual({ text: textFor(loaded) });
  });

  it('shows the address when another page loaded', async () => {
    movesTo('https://shop.test/login');
    expect(await navigate.run({ url: '/account' }, context())).toEqual({
      text: textFor('https://shop.test/login'),
      summary: 'https://shop.test/login',
    });
  });

  it.each(['back', 'forward'])('shows the address after going %s', async (url) => {
    movesTo('https://shop.test/help');
    expect(await navigate.run({ url }, context())).toEqual({
      text: textFor('https://shop.test/help'),
      summary: 'https://shop.test/help',
    });
  });
});

describe('scrolling', () => {
  beforeEach(() => {
    pageAnswers({ width: 800, height: 600 });
    vi.spyOn(fakeBrowser.debugger.onDetach, 'addListener').mockReturnValue();
    vi.spyOn(fakeBrowser.debugger.onEvent, 'addListener').mockReturnValue();
    vi.spyOn(fakeBrowser.debugger, 'attach').mockResolvedValue();
    vi.spyOn(fakeBrowser.debugger, 'sendCommand').mockResolvedValue({} as never);
  });

  it.each([
    [undefined, '1', '1 screen'],
    [2, '2', '2 screens'],
    [0.5, '0.5', '0.5 screens'],
  ])('says how far, not which way (amount %s)', async (amount, inText, summary) => {
    const args = { direction: 'down' as const, ...(amount === undefined ? {} : { amount }) };
    expect(await scroll.run(args, context())).toEqual({
      text: `Scrolled down by ${inText} screen(s). Call read_page or screenshot to see what is visible now.`,
      summary,
    });
  });
});

describe('looking at the screen', () => {
  it('adds nothing to the title of a screenshot', async () => {
    expect(await screenshot.run({}, context())).toEqual({
      text: 'Screenshot of the visible area, 1024x640 pixels.',
      image: 'data:image/jpeg;base64,AA',
    });
  });

  it('adds nothing to the title of a zoom', async () => {
    expect(await zoom.run({ x: 10, y: 20, width: 100, height: 50 }, context())).toEqual({
      text: 'Zoomed view of 100x50 at (10, 20), enlarged to 400x200.',
      image: 'data:image/jpeg;base64,BB',
    });
  });
});

describe('a recording', () => {
  // On already, with no frames to save.
  const recorder = {
    recording: true,
    capture: () => Promise.resolve(),
    stop: () => Promise.resolve(null),
  } as unknown as NonNullable<ToolContext['recorder']>;

  it('says that it is on already', async () => {
    expect(await gifRecording.run({ action: 'start' }, context({ recorder }))).toEqual({
      text: 'Already recording.',
      summary: 'already recording',
    });
  });

  it('says that there is nothing to save', async () => {
    expect(await gifRecording.run({ action: 'stop' }, context({ recorder }))).toEqual({
      text: 'Nothing was recorded.',
      summary: 'nothing recorded',
    });
  });
});

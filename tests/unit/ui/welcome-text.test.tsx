// @vitest-environment jsdom
// What the welcome page says, from docs/design/copy-deck-pages.md.
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import { App } from '../../../src/entrypoints/welcome/App.tsx';

const LM_STUDIO = 'http://localhost:1234';

/** A server at LM Studio's usual address, with one model that can do `capabilities`. */
function startServer(capabilities: string[]) {
  vi.stubGlobal('fetch', (url: string) => {
    if (url === `${LM_STUDIO}/v1/models`) {
      return Promise.resolve(Response.json({ data: [{ id: 'mock' }] }));
    }
    if (url === `${LM_STUDIO}/api/show`) return Promise.resolve(Response.json({ capabilities }));
    return Promise.reject(new TypeError('Failed to fetch'));
  });
}

async function openPage() {
  render(<App />);
  await screen.findByRole('main');
}

/** Opens the page and picks the server, which shows steps 2 and 3. */
async function connect() {
  await openPage();
  fireEvent.click(screen.getByRole('button', { name: 'Find servers' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Use this' }));
  await screen.findByRole('heading', { name: '3. Start' });
}

const step = (name: string) => within(screen.getByRole('region', { name }));

beforeEach(() => {
  fakeBrowser.reset();
  vi.stubGlobal('fetch', () => Promise.reject(new TypeError('Failed to fetch')));
  vi.spyOn(fakeBrowser.declarativeNetRequest, 'updateDynamicRules').mockResolvedValue();
  vi.spyOn(fakeBrowser.declarativeNetRequest, 'getDynamicRules').mockResolvedValue([] as never);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('the top and bottom of the page', () => {
  it('is headed by what the page is for', async () => {
    await openPage();
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Set up Eves');
  });

  it('ends with where messages go and links to the two docs', async () => {
    await openPage();
    const lastLine = screen.getByRole('contentinfo');
    expect(lastLine.textContent).toBe(
      "By default, Eves sends your messages and page content only to the server you choose. See the privacy policy and setup guides in the project's docs.",
    );
    const links = within(lastLine).getAllByRole<HTMLAnchorElement>('link');
    expect(
      links.map(({ textContent, href, target, rel }) => [textContent, href, target, rel]),
    ).toEqual([
      [
        'privacy policy',
        'https://github.com/Evers-Perez/eves-chrome-extension/blob/main/PRIVACY.md',
        '_blank',
        'noreferrer',
      ],
      [
        'setup guides',
        'https://github.com/Evers-Perez/eves-chrome-extension/tree/main/docs/servers',
        '_blank',
        'noreferrer',
      ],
    ]);
  });
});

describe('step 1, the server', () => {
  it('says which servers work and where the chats go', async () => {
    await openPage();
    const intro = step('1. Connect your server').getByText(/^Eves talks to/);
    expect(intro.textContent).toBe(
      'Eves talks to an OpenAI-compatible server you run: Ollama, LM Studio, llama.cpp, vLLM or similar. Your chats go nowhere else.',
    );
  });

  it('says what to do when no server is found', async () => {
    await openPage();
    fireEvent.click(screen.getByRole('button', { name: 'Find servers' }));
    expect((await screen.findByRole('status')).textContent).toBe(
      'No server answered at the usual addresses on this computer. Start one, or enter its address below.',
    );
  });

  it('says the API key is optional', async () => {
    await openPage();
    fireEvent.click(screen.getByText('Enter an address'));
    expect(screen.getByLabelText('API key (optional)')).toBeDefined();
  });

  it("says what to do when the answer isn't from a model server", async () => {
    vi.stubGlobal('fetch', () => Promise.resolve(new Response('<!doctype html>')));
    await openPage();
    fireEvent.click(screen.getByText('Enter an address'));
    fireEvent.change(screen.getByLabelText('Server address'), { target: { value: LM_STUDIO } });
    fireEvent.click(screen.getByRole('button', { name: 'Connect' }));
    expect((await screen.findByRole('alert')).textContent).toMatch(
      /^Eves couldn't read the server's answer\. Check the address\. \(Unexpected token/,
    );
  });
});

describe('step 2, the model', () => {
  it.each([
    {
      model: 'without tool calling',
      capabilities: ['completion'],
      note: 'This model has no tool calling. Chat works as usual, but Browse is less reliable.',
    },
    {
      model: 'with tools and images',
      capabilities: ['completion', 'tools', 'vision'],
      note: 'Works in Chat and Browse, and can see screenshots.',
    },
    {
      model: 'with tools only',
      capabilities: ['completion', 'tools'],
      note: "Works in Chat and Browse, but can't see screenshots, so it reads pages as text.",
    },
  ])('says what a model $model can do', async ({ capabilities, note }) => {
    startServer(capabilities);
    await connect();
    expect(await step('2. Choose a model').findByText(note)).toBeDefined();
  });
});

describe('step 3, start', () => {
  beforeEach(async () => {
    startServer(['completion', 'tools']);
    await connect();
  });

  it('gives six tips, with what Eves asks and what it blocks apart', () => {
    const tips = step('3. Start').getAllByRole('listitem');
    expect(tips.map((tip) => tip.textContent)).toEqual([
      "Chat with your model, or ask about the page you're on.",
      'Browse gives Eves a task. It opens pages, reads them, clicks and types in a tab group named after the task.',
      "By default, Eves asks before it clicks or types on sites you haven't allowed. By default, it also asks on every site when it notices a step that enters a password, uploads a file, or clicks a button or link that says buy, delete or send. It can miss some. You can change both in settings.",
      'Eves blocks a built-in list of banking and payment sites until you allow them.',
      "Chrome shows a debugging bar while Eves clicks and types, because that's how it sends real input. Press Cancel on the bar to stop Eves clicking and typing in that tab.",
      'Pin Eves to the toolbar (the puzzle piece icon) and click it to open the side panel.',
    ]);
  });

  it('puts the two modes and the promise to ask in bold', () => {
    const bold = step('3. Start').getAllByRole('strong');
    expect(bold.map((el) => el.textContent)).toEqual([
      'Chat',
      'Browse',
      'asks before it clicks or types',
    ]);
  });

  it('opens the side panel or the settings', () => {
    const buttons = step('3. Start').getAllByRole('button');
    expect(buttons.map((button) => button.textContent)).toEqual([
      'Open side panel',
      'All settings',
    ]);
  });
});

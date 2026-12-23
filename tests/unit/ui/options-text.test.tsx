// @vitest-environment jsdom
// What the settings page says, from docs/design/copy-deck-pages.md. The
// Shortcuts and Skills sections have their own tests.
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import { App } from '../../../src/entrypoints/options/App.tsx';

beforeEach(async () => {
  fakeBrowser.reset();
  vi.stubGlobal('fetch', () => Promise.reject(new TypeError('Failed to fetch')));
  vi.spyOn(fakeBrowser.declarativeNetRequest, 'updateDynamicRules').mockResolvedValue();
  vi.spyOn(fakeBrowser.declarativeNetRequest, 'getDynamicRules').mockResolvedValue([] as never);
  render(<App />);
  await screen.findByRole('main');
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

/** The section under a heading. */
function section(name: string) {
  const el = screen.getByRole('heading', { level: 2, name }).closest('section');
  if (!el) throw new Error(`no section around ${name}`);
  return within(el);
}

/** The line of help under a field, found by the field's label. */
const hintOf = (label: string) =>
  screen.getByLabelText(label, { exact: true }).closest('.field')?.lastElementChild?.textContent;

const optionsOf = (label: string) =>
  within(screen.getByLabelText(label, { exact: true }))
    .getAllByRole('option')
    .map((option) => option.textContent);

describe('server and model', () => {
  it('asks for the server address', () => {
    expect(section('Server').getByLabelText('Server address')).toBeDefined();
  });

  it('says how to get the list of models, or to type a name', () => {
    expect(section('Model').getByLabelText<HTMLInputElement>('Model').placeholder).toBe(
      'Test the connection, or type a name',
    );
  });

  it("says what to do when the answer isn't from a model server", async () => {
    vi.stubGlobal('fetch', () => Promise.resolve(new Response('<!doctype html>')));
    fireEvent.click(screen.getByRole('button', { name: 'Test connection' }));
    const alert = await section('Server').findByRole('alert');
    expect(alert.textContent).toMatch(
      /^Eves couldn't read the server's answer\. Check the address\. \(Unexpected token/,
    );
  });
});

describe('replies', () => {
  it.each([
    [
      'Reasoning effort',
      'At higher levels the model thinks longer before it answers. Not every model accepts every level.',
    ],
    [
      'Max tokens per reply',
      "Stopping a reply doesn't stop the server, so it keeps writing up to this limit.",
    ],
    ['Page text limit', 'The most characters Eves sends when you ask about a page.'],
  ])('says what %s does', (label, hint) => {
    expect(hintOf(label)).toBe(hint);
  });
});

describe('browse mode', () => {
  it('says what Eves does in it', () => {
    expect(
      section('Browse mode').getByText(
        'In Browse mode Eves reads and acts on pages to do a task, one step at a time.',
      ),
    ).toBeDefined();
  });

  it.each([
    [
      'Reasoning effort per step',
      'Each step is a separate request, so low effort keeps tasks fast.',
    ],
    [
      'Tasks at once',
      'How many Browse tasks can run at the same time. A local server may still answer them one by one.',
    ],
    [
      'Context budget (tokens)',
      "Eves trims older page reads and screenshots to fit. Keep this below your server's context size minus the max tokens per step.",
    ],
  ])('says what %s does', (label, hint) => {
    expect(hintOf(label)).toBe(hint);
  });

  it('names the step token limit the way its hint does', () => {
    expect(screen.getByLabelText('Max tokens per step')).toBeDefined();
  });

  it('names the ways to offer tools and when to send screenshots', () => {
    expect(optionsOf('Tool calling')).toEqual(['Detect', 'Through the API', 'In the prompt']);
    expect(optionsOf('Screenshots')).toEqual(['If the model takes images', 'Always', 'Never']);
  });

  it('says what running JavaScript allows', () => {
    expect(
      screen.getByRole('checkbox', {
        name: 'Let Eves run JavaScript in pages. Scripts can do anything the page can. On sites set to Ask, Eves asks before it runs a script, unless you already approved the site for the task.',
      }),
    ).toBeDefined();
  });
});

describe('permissions', () => {
  it('says what a permission covers', () => {
    expect(
      section('Permissions').getByText(
        "What Eves may do on each site in Browse mode. A site's setting covers its subdomains too.",
      ),
    ).toBeDefined();
  });

  it('offers Ask and Auto for other sites, and says what each does', () => {
    expect(optionsOf('Other sites')).toEqual(['Ask', 'Auto']);
    expect(hintOf('Other sites')).toBe(
      'Eves reads and opens pages without asking. With Ask it asks before it clicks or types, and with Auto it asks only when a checkbox below says so.',
    );
  });

  it('says what each checkbox does when it is on', () => {
    const boxes = section('Permissions').getAllByRole<HTMLInputElement>('checkbox');
    expect(boxes.map((box) => box.labels?.[0]?.textContent)).toEqual([
      'Block well-known banking, payment and account security sites unless you allow them',
      'Ask on every site when Eves notices a step that enters a password, uploads a file, or clicks a button or link that says buy, delete or send',
      'Ask for a plan to approve before Eves acts',
    ]);
  });
});

describe('the sections that save on their own', () => {
  it('says when a theme applies', () => {
    expect(
      section('Appearance').getByText(
        'Changes the side panel and this page as soon as you pick one.',
      ),
    ).toBeDefined();
  });

  it('says how to send a saved file and where it stays', () => {
    const intro = section('Saved files').getByText(/^Files you save in this browser/);
    expect(intro.textContent).toBe(
      'Files you save in this browser and send by typing @ in a message. Each one stays on this computer until you or Eves uses it.',
    );
    expect(within(intro).getByText('@').tagName).toBe('CODE');
  });

  it('says what the bridge lets other apps do, that it is off, and how to set it up', async () => {
    const bridge = section('Bridge for other apps');
    expect(
      bridge.getByText(
        "Lets AI apps on this computer that speak MCP use Eves's browser tools. They follow your site permissions, and Eves asks for approval with a notification.",
      ),
    ).toBeDefined();
    expect((await bridge.findByRole('status')).textContent).toBe('Off');
    expect(bridge.getByText('Setup steps').tagName).toBe('SUMMARY');
  });
});

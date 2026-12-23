// What each action tool says about an element: to the person, in the approval
// prompt and the step summary, and to the model, in the tool result.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import type { ElementInfo } from '../../../src/browser/page-actions.ts';
import type { AccessRequest } from '../../../src/permissions/gate.ts';
import type { Tool, ToolContext } from '../../../src/tools/types.ts';

// The page and the debugger are the outside world here. The end-to-end tests
// run the same tools against real ones.
const page = vi.hoisted((): { answers: Record<string, unknown> } => ({ answers: {} }));
vi.mock('../../../src/browser/scripting.ts', () => ({
  runInTab: (_tabId: number, func: { name: string }, args: unknown[]) => {
    const answer = page.answers[func.name];
    return Promise.resolve(
      typeof answer === 'function' ? (answer as (...a: unknown[]) => unknown)(...args) : answer,
    );
  },
}));
vi.mock('../../../src/browser/debugger.ts', () => ({
  cdp: () => Promise.resolve(),
  insertText: () => Promise.resolve(),
  mouseClick: () => Promise.resolve(),
  mouseDrag: () => Promise.resolve(),
  mouseMove: () => Promise.resolve(),
}));

const { click } = await import('../../../src/tools/click.ts');
const { drag } = await import('../../../src/tools/drag.ts');
const { formInput } = await import('../../../src/tools/form-input.ts');
const { hover } = await import('../../../src/tools/hover.ts');
const { key } = await import('../../../src/tools/key.ts');
const { type } = await import('../../../src/tools/type.ts');
const { uploadFile } = await import('../../../src/tools/upload.ts');

// The fake tab has an address and no title.
const PAGE = 'Page:  (https://shop.test/)';

const el = (role: string, name: string, inputType?: string): ElementInfo => ({
  role,
  name,
  tag: role,
  ...(inputType ? { inputType } : {}),
});
const located = (info: ElementInfo) => ({ ok: true, x: 5, y: 5, inViewport: true, ...info });
const viewportInfo = { width: 1000, height: 500, dpr: 1 };
/** A form field that reports what a real one does once it is set. */
const field = (info: ElementInfo, result: string) => (_ref: string, _v: unknown, dry: boolean) => ({
  ok: true,
  info,
  result: dry ? 'unchanged' : result,
});

let tabId: number;
beforeEach(async () => {
  fakeBrowser.reset();
  const tab = await fakeBrowser.tabs.create({ url: 'https://shop.test/' });
  tabId = tab.id ?? 0;
});

async function run(tool: unknown, args: Record<string, unknown>, answers: Record<string, unknown>) {
  page.answers = answers;
  const asked: AccessRequest[] = [];
  const ctx = {
    tabs: { currentTabId: tabId },
    signal: new AbortController().signal,
    vision: false,
    authorize: (request: AccessRequest) => {
      asked.push(request);
      return Promise.resolve();
    },
  } as unknown as ToolContext;
  const result = await (tool as Tool).run(args, ctx);
  return { prompt: asked.at(-1)?.description, summary: result.summary, model: result.text };
}

describe('click', () => {
  it('names the element to the person and gives the model its ref', async () => {
    expect(
      await run(click, { ref: 'e12' }, { locateElement: located(el('button', 'Send message')) }),
    ).toEqual({
      prompt: 'Click "Send message"',
      summary: '"Send message"',
      model: `Clicked [e12] button "Send message". ${PAGE}`,
    });
  });

  it('says what an element with no name is', async () => {
    expect(
      await run(click, { ref: 'e3' }, { locateElement: located(el('textbox', '', 'checkbox')) }),
    ).toEqual({
      prompt: 'Click the checkbox',
      summary: 'the checkbox',
      model: `Clicked [e3] textbox. ${PAGE}`,
    });
  });

  it('leaves the coordinates to the model', async () => {
    const at = (info: ElementInfo | null) =>
      run(click, { coordinate: [40, 60] }, { viewportInfo, elementAtPoint: info });
    expect(await at(el('a', 'Checkout'))).toEqual({
      prompt: 'Click "Checkout"',
      summary: '"Checkout"',
      model: `Clicked a "Checkout" at (40, 60). ${PAGE}`,
    });
    expect(await at(el('div', ''))).toEqual({
      prompt: 'Click an item with no name',
      summary: 'an item with no name',
      model: `Clicked div at (40, 60). ${PAGE}`,
    });
    expect(await at(null)).toEqual({
      prompt: 'Click the page',
      summary: 'the page',
      model: `Clicked the page at (40, 60). ${PAGE}`,
    });
  });
});

describe('hover', () => {
  it('names the element', async () => {
    expect(
      await run(hover, { ref: 'e2' }, { locateElement: located(el('link', 'Menu')) }),
    ).toMatchObject({ summary: '"Menu"', model: 'Hovering over [e2] link "Menu".' });
  });
});

describe('drag', () => {
  it('names both elements', async () => {
    const locateElement = (ref: string) =>
      located(ref === 'e1' ? el('div', 'Card') : el('listbox', ''));
    expect(await run(drag, { from_ref: 'e1', to_ref: 'e2' }, { locateElement })).toEqual({
      prompt: 'Drag "Card" to the list',
      summary: '"Card" → the list',
      model: `Dragged [e1] div "Card" to [e2] listbox. ${PAGE}`,
    });
  });
});

describe('type', () => {
  it('names the field given by ref', async () => {
    const into = (info: ElementInfo) =>
      run(type, { ref: 'e1', text: 'Ada' }, { focusElement: { ok: true, info } });
    expect(await into(el('input', 'Name', 'text'))).toEqual({
      prompt: 'Type "Ada" into "Name"',
      summary: '"Ada" → "Name"',
      model: `Typed 3 characters into [e1] "Name". ${PAGE}`,
    });
    expect(await into(el('input', '', 'text'))).toEqual({
      prompt: 'Type "Ada" into the text field',
      summary: '"Ada" → the text field',
      model: `Typed 3 characters into [e1] input. ${PAGE}`,
    });
  });

  it('names the field that has the focus, and hides a password', async () => {
    const into = (info: ElementInfo | null) =>
      run(type, { text: 'hunter2' }, { focusedElement: info });
    expect(await into(el('textbox', 'Password', 'password'))).toEqual({
      prompt: 'Type (hidden) into "Password"',
      summary: '(hidden) → "Password"',
      model: `Typed 7 characters into textbox "Password". ${PAGE}`,
    });
    expect(await into(el('textbox', '', 'password'))).toEqual({
      prompt: 'Type (hidden) into the password field',
      summary: '(hidden) → the password field',
      model: `Typed 7 characters into textbox. ${PAGE}`,
    });
    expect(await into(null)).toEqual({
      prompt: 'Type "hunter2" into the focused field',
      summary: '"hunter2" → the focused field',
      model: `Typed 7 characters into the focused field. ${PAGE}`,
    });
  });
});

describe('key', () => {
  it('names the field that has the focus, and has no summary', async () => {
    const press = (info: ElementInfo | null) =>
      run(key, { keys: 'Enter' }, { focusedElement: info });
    expect(await press(el('textbox', 'Name', 'text'))).toEqual({
      prompt: 'Press Enter in "Name"',
      summary: undefined,
      model: `Pressed Enter in textbox "Name". ${PAGE}`,
    });
    expect(await press(el('textbox', '', 'search'))).toEqual({
      prompt: 'Press Enter in the search field',
      summary: undefined,
      model: `Pressed Enter in textbox. ${PAGE}`,
    });
    expect(await press(null)).toEqual({
      prompt: 'Press Enter',
      summary: undefined,
      model: `Pressed Enter. ${PAGE}`,
    });
  });
});

describe('form_input', () => {
  const set = (value: string | boolean, info: ElementInfo, result: string) =>
    run(formInput, { ref: 'e2', value }, { setFormValue: field(info, result) });

  it('names a text field, without saying it was set', async () => {
    expect(await set('Ada', el('input', 'Name', 'text'), 'set')).toEqual({
      prompt: 'Set "Name" to "Ada"',
      summary: '"Name"',
      model: '[e2] "Name": set.',
    });
    expect(await set('Hi', el('textarea', ''), 'set')).toEqual({
      prompt: 'Set the text field to "Hi"',
      summary: 'the text field',
      model: '[e2] textarea: set.',
    });
  });

  it('hides the value of a password field', async () => {
    expect(await set('hunter2', el('input', 'Password', 'password'), 'set')).toEqual({
      prompt: 'Set "Password" to (hidden)',
      summary: '"Password"',
      model: '[e2] "Password": set.',
    });
  });

  it('says which option of a menu was chosen', async () => {
    expect(await set('large', el('select', 'Size'), 'selected "Large"')).toEqual({
      prompt: 'Set "Size" to "large"',
      summary: '"Size" selected "Large"',
      model: '[e2] "Size": selected "Large".',
    });
  });

  it('asks to check or uncheck a box', async () => {
    const gift = el('input', 'Gift wrap', 'checkbox');
    expect(await set(true, gift, 'checked')).toEqual({
      prompt: 'Check "Gift wrap"',
      summary: '"Gift wrap" checked',
      model: '[e2] "Gift wrap": checked.',
    });
    expect(await set(false, gift, 'unchecked')).toEqual({
      prompt: 'Uncheck "Gift wrap"',
      summary: '"Gift wrap" unchecked',
      model: '[e2] "Gift wrap": unchecked.',
    });
    expect(await set(true, el('input', '', 'radio'), 'checked')).toEqual({
      prompt: 'Check the radio button',
      summary: 'the radio button checked',
      model: '[e2] input: checked.',
    });
  });

  it('sets a box the way the prompt said when the model sends a word', async () => {
    for (const [word, prompt, sent] of [
      ['true', 'Check "Gift wrap"', true],
      ['yes', 'Check "Gift wrap"', true],
      ['False', 'Uncheck "Gift wrap"', false],
      ['off', 'Uncheck "Gift wrap"', false],
    ] as const) {
      const values: unknown[] = [];
      const setFormValue = (_ref: string, value: unknown, dry: boolean) => {
        if (!dry) values.push(value);
        return { ok: true, info: el('input', 'Gift wrap', 'checkbox'), result: 'checked' };
      };
      const said = await run(formInput, { ref: 'e2', value: word }, { setFormValue });
      expect(said.prompt).toBe(prompt);
      expect(values).toEqual([sent]);
    }
  });
});

describe('upload_file', () => {
  it('names the control and says who wrote the file', async () => {
    const to = (info: ElementInfo) =>
      run(
        uploadFile,
        { ref: 'e1', name: 'notes.txt', content: 'hello file' },
        { putFile: { ok: true, info, how: 'input' } },
      );
    expect(await to(el('file input', 'Attachment'))).toEqual({
      prompt: 'Upload "notes.txt" (10 B, from text Eves wrote) to "Attachment"',
      summary: 'notes.txt → "Attachment"',
      model: `Attached "notes.txt" (10 B) on [e1] "Attachment". ${PAGE}`,
    });
    expect(await to(el('file input', ''))).toEqual({
      prompt: 'Upload "notes.txt" (10 B, from text Eves wrote) to the file field',
      summary: 'notes.txt → the file field',
      model: `Attached "notes.txt" (10 B) on [e1] file input. ${PAGE}`,
    });
  });
});

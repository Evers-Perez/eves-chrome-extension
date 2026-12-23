// @vitest-environment jsdom
// How the page scripts name an element. jsdom has no layout, so the parts of
// it they read are filled in here. tests/e2e/field-names.spec.ts covers the
// same names in a real browser.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  elementAtPoint,
  focusedElement,
  focusElement,
  locateElement,
  putFile,
} from '../../../src/browser/page-actions.ts';

beforeEach(() => {
  document.body.innerHTML = '';
  Object.defineProperties(HTMLElement.prototype, {
    innerText: {
      configurable: true,
      get(this: HTMLElement) {
        return this.textContent;
      },
    },
    isContentEditable: {
      configurable: true,
      get(this: HTMLElement) {
        const host = this.closest('[contenteditable]');
        return host !== null && host.getAttribute('contenteditable') !== 'false';
      },
    },
  });
  Element.prototype.scrollIntoView = () => undefined;
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 100, 20));
});

/** Puts the HTML on the page and returns the element with the id "it", or the first one. */
function show(html: string): Element {
  document.body.innerHTML = html;
  const el = document.querySelector('#it') ?? document.body.firstElementChild;
  if (!el) throw new Error('The page is empty.');
  document.elementFromPoint = () => el;
  (globalThis as unknown as { __evesRefs: unknown }).__evesRefs = {
    byRef: new Map([['e1', new WeakRef(el)]]),
  };
  return el;
}

function located(html: string) {
  show(html);
  const found = locateElement('e1');
  if (!found.ok) throw new Error(found.error);
  return found;
}

describe('locateElement', () => {
  it.each(['password', 'text', 'email', 'number', 'checkbox', 'image'])(
    'gives an unlabelled %s input no name, whatever its value',
    (type) => {
      expect(located(`<input type="${type}" value="42" />`).name).toBe('');
    },
  );

  it.each(['submit', 'button', 'reset'])('names a %s input by its value', (type) => {
    expect(located(`<input type="${type}" value="Save" />`).name).toBe('Save');
  });

  it.each([
    ['its label', '<label>City <input id="it" value="Oslo" /></label>', 'City'],
    ['its aria-label', '<input aria-label="City" value="Oslo" />', 'City'],
    ['its placeholder', '<input placeholder="Your city" value="Oslo" />', 'Your city'],
    ['its title', '<input title="City" value="Oslo" />', 'City'],
  ])('names a filled-in input by %s', (_by, html, name) => {
    expect(located(html).name).toBe(name);
  });

  it('gives an element that is not HTML no name', () => {
    expect(located('<svg role="button"></svg>').name).toBe('');
  });
});

// Each of these describes the element for a tool: click, hover and drag by
// ref, the same by position, type, key, and a file dropped on the element.
describe.each<[string, () => { name: string } | null]>([
  [
    'locateElement',
    () => {
      const found = locateElement('e1');
      return found.ok ? found : null;
    },
  ],
  ['elementAtPoint', () => elementAtPoint(50, 10)],
  [
    'focusElement',
    () => {
      const focused = focusElement('e1', false);
      return focused.ok ? focused.info : null;
    },
  ],
  ['focusedElement', () => focusedElement()],
  [
    'putFile',
    () => {
      const put = putFile('e1', 'a.txt', 'text/plain', '', true);
      return put.ok ? put.info : null;
    },
  ],
])('%s', (_name, describeIt) => {
  const nameOf = (html: string) => {
    const el = show(html);
    (el as HTMLElement).tabIndex = 0;
    (el as HTMLElement).focus();
    return describeIt()?.name;
  };

  it('gives an unlabelled editable area no name, whatever is typed in it', () => {
    expect(nameOf('<div contenteditable="true">half a draft</div>')).toBe('');
    expect(nameOf('<div contenteditable role="textbox">half a draft</div>')).toBe('');
  });

  it('names an editable area by its label', () => {
    expect(nameOf('<div contenteditable="true" aria-label="Reply">half a draft</div>')).toBe(
      'Reply',
    );
  });

  it('names an element that cannot be edited by its text', () => {
    expect(nameOf('<div>Total</div>')).toBe('Total');
    expect(nameOf('<div contenteditable="false">Total</div>')).toBe('Total');
  });

  it('names a link inside an editable area by its text', () => {
    expect(nameOf('<div contenteditable="true">See <a id="it" href="/a">the plan</a></div>')).toBe(
      'the plan',
    );
  });
});

describe('elementAtPoint', () => {
  it.each([
    ['a paragraph', '<p id="it">half a draft</p>'],
    ['bold text', '<p>half <b id="it">a draft</b></p>'],
  ])('takes %s inside an editable area for the area', (_what, inside) => {
    show(`<main role="main"><div contenteditable="true" aria-label="Reply">${inside}</div></main>`);
    expect(elementAtPoint(50, 10)).toMatchObject({ tag: 'div', name: 'Reply' });
    show(`<main role="main"><div contenteditable="true">${inside}</div></main>`);
    expect(elementAtPoint(50, 10)).toMatchObject({ tag: 'div', name: '' });
  });

  // Text in a block that cannot be edited is the page's own, not typed.
  const block = '<div contenteditable="false"><span id="it">Delete</span></div>';

  it.each([
    ['a labelled', 'aria-label="Page body"'],
    ['an unlabelled', ''],
  ])('names a block that cannot be edited in %s editable area by its text', (_which, label) => {
    show(`<div contenteditable="true" ${label}>half a draft ${block}</div>`);
    expect(elementAtPoint(50, 10)).toMatchObject({ tag: 'span', name: 'Delete' });
  });

  it('names an unlabelled text box by the block in it that cannot be edited', () => {
    show(`<div contenteditable="true" role="textbox">half a draft ${block}</div>`);
    expect(elementAtPoint(50, 10)).toMatchObject({ role: 'textbox', name: 'Delete' });
  });

  it.each(['submit', 'button', 'reset'])('names a %s input by its value', (type) => {
    show(`<input type="${type}" value="Delete account" />`);
    expect(elementAtPoint(50, 10)).toMatchObject({ tag: 'input', name: 'Delete account' });
  });

  it('names a button input by its label before its value', () => {
    show('<input type="submit" value="Go" aria-label="Search the shop" />');
    expect(elementAtPoint(50, 10)).toMatchObject({ name: 'Search the shop' });
  });

  it('names a button input with an empty label by its value', () => {
    show('<input type="submit" value="Delete account" aria-label="" />');
    expect(elementAtPoint(50, 10)).toMatchObject({ name: 'Delete account' });
  });

  it.each(['text', 'password', 'email', 'number', 'checkbox', 'image'])(
    'does not name a %s input by its value',
    (type) => {
      show(`<input type="${type}" value="42" />`);
      expect(elementAtPoint(50, 10)).toMatchObject({ tag: 'input', name: '' });
    },
  );
});

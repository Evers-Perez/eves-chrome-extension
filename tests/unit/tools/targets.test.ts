import { describe, expect, it } from 'vitest';
import { describeForPerson } from '../../../src/tools/targets.ts';

const unnamed = (role: string, inputType?: string) =>
  describeForPerson({ role, name: '', ...(inputType ? { inputType } : {}) });

describe('describeForPerson', () => {
  it('gives the name in quotes, without the role', () => {
    expect(describeForPerson({ role: 'button', name: 'Send message' })).toBe('"Send message"');
    expect(describeForPerson({ role: 'div', name: 'Card' })).toBe('"Card"');
    expect(describeForPerson({ role: 'textbox', name: 'Gift wrap', inputType: 'checkbox' })).toBe(
      '"Gift wrap"',
    );
  });

  it('uses the name meant for the person when there is one', () => {
    const box = { role: 'textbox', name: 'on', inputType: 'checkbox' };
    expect(describeForPerson({ ...box, shownName: '' })).toBe('the checkbox');
    expect(describeForPerson({ ...box, shownName: 'Gift wrap' })).toBe('"Gift wrap"');
  });

  it('calls a position with no element the page', () => {
    expect(describeForPerson(null)).toBe('the page');
  });

  it.each([
    ['textbox', 'the text field'],
    ['searchbox', 'the search field'],
    ['combobox', 'the drop-down'],
    ['listbox', 'the list'],
    ['spinbutton', 'the number field'],
    ['radio', 'the radio button'],
    ['button', 'the button'],
    ['link', 'the link'],
    ['checkbox', 'the checkbox'],
    ['slider', 'the slider'],
  ])('puts the role %s in plain words', (role, words) => {
    expect(unnamed(role)).toBe(words);
  });

  it.each([
    ['a', 'the link'],
    ['img', 'the image'],
    ['select', 'the drop-down'],
    ['textarea', 'the text field'],
    // What putFile calls a file input, which it reports without an input type.
    ['file input', 'the file field'],
  ])('puts the tag %s in plain words', (tag, words) => {
    expect(unnamed(tag)).toBe(words);
  });

  it.each([
    ['checkbox', 'the checkbox'],
    ['radio', 'the radio button'],
    ['button', 'the button'],
    ['submit', 'the button'],
    ['reset', 'the button'],
    ['image', 'the button'],
    ['file', 'the file field'],
    ['password', 'the password field'],
    ['search', 'the search field'],
    ['number', 'the number field'],
    ['range', 'the slider'],
    ['text', 'the text field'],
    ['email', 'the text field'],
    ['date', 'the text field'],
  ])('lets the type of an <input type="%s"> decide', (type, words) => {
    expect(unnamed('textbox', type)).toBe(words);
    expect(unnamed('input', type)).toBe(words);
  });

  it('keeps a role the page gave an input over its type', () => {
    expect(unnamed('combobox', 'text')).toBe('the drop-down');
    expect(unnamed('button', 'checkbox')).toBe('the button');
  });

  it.each(['div', 'span', 'label', 'body', 'tooltip', '', 'constructor', 'toString'])(
    'has no word for %j',
    (role) => {
      expect(unnamed(role)).toBe('an item with no name');
    },
  );
});

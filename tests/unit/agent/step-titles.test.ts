import { describe, expect, it } from 'vitest';
import { stepTitle } from '../../../src/agent/step-titles.ts';

describe('stepTitle', () => {
  it.each([
    ['propose_plan', 'Propose a plan'],
    ['read_page', 'Read the page'],
    ['find', 'Find'],
    ['get_page_text', 'Read the text'],
    ['screenshot', 'Take a screenshot'],
    ['zoom', 'Zoom in'],
    ['click', 'Click'],
    ['type', 'Type'],
    ['form_input', 'Set field'],
    ['key', 'Press'],
    ['scroll', 'Scroll'],
    ['hover', 'Hover'],
    ['drag', 'Drag'],
    ['javascript', 'Run script'],
    ['resize_window', 'Resize the window'],
    ['upload_file', 'Upload'],
    ['load_skill', 'Use skill'],
    ['read_saved_file', 'Read saved file'],
    ['gif_recording', 'Record a GIF'],
    ['batch', 'Several actions'],
    ['read_console_messages', 'Read the console'],
    ['read_network_requests', 'Read network requests'],
    ['navigate', 'Go to'],
    ['tabs_context', 'List tabs'],
    ['tabs_create', 'Open a tab'],
    ['switch_tab', 'Switch tab'],
  ])('names a %s step “%s”', (name, title) => {
    expect(stepTitle(name, {})).toBe(title);
  });

  it('falls back to the name of a tool it has no label for', () => {
    expect(stepTitle('fold_paper', {})).toBe('fold_paper');
  });

  it.each([
    ['find', { query: 'about' }, 'Find “about”'],
    ['navigate', { url: 'https://example.com/' }, 'Go to https://example.com/'],
    ['tabs_create', { url: 'https://example.com/' }, 'Open a tab https://example.com/'],
    ['key', { keys: 'Control+A' }, 'Press Control+A'],
    ['scroll', { direction: 'down', amount: 2 }, 'Scroll down'],
  ])('adds what a %s step is about', (name, args, title) => {
    expect(stepTitle(name, args)).toBe(title);
  });

  it.each([
    ['back', 'Go back'],
    ['forward', 'Go forward'],
  ])('reads as a move through the history for %s', (url, title) => {
    expect(stepTitle('navigate', { url })).toBe(title);
  });

  it('leaves the address out of an upload', () => {
    expect(stepTitle('upload_file', { ref: 'e3', url: 'https://example.com/cv.pdf' })).toBe(
      'Upload',
    );
  });

  it.each([
    ['click', { ref: 'e12' }, 'Click'],
    ['type', { ref: '[e12]', text: 'Ada' }, 'Type'],
    ['form_input', { ref: 'e12', value: true }, 'Set field'],
    ['key', { ref: 'e12', keys: 'Enter' }, 'Press Enter'],
    ['scroll', { ref: 'e12' }, 'Scroll'],
  ])('never shows the ref of the element of a %s step', (name, args, title) => {
    expect(stepTitle(name, args)).toBe(title);
  });
});

// @vitest-environment jsdom
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import * as icons from '../../../src/ui/icons.tsx';

const SOLID = ['RecordIcon', 'StopIcon'];
const LINE = [
  'ArrowLeftIcon',
  'ArrowUpIcon',
  'CheckIcon',
  'ChevronDownIcon',
  'ChevronRightIcon',
  'ClockIcon',
  'CloseIcon',
  'FolderIcon',
  'GearIcon',
  'ImageIcon',
  'PageIcon',
  'PaperclipIcon',
  'PlusIcon',
  'SpinnerIcon',
];

describe('icons', () => {
  afterEach(cleanup);

  it('exports the icons in docs/design/icons.md', () => {
    expect(Object.keys(icons).sort()).toEqual([...LINE, ...SOLID].sort());
  });

  describe.each(Object.entries(icons))('%s', (name, Icon) => {
    it('is one svg, hidden from assistive technology', () => {
      const { container } = render(<Icon />);
      expect(container.children).toHaveLength(1);
      const svg = container.firstElementChild;
      expect(svg?.tagName).toBe('svg');
      expect(svg?.getAttribute('aria-hidden')).toBe('true');
      expect(svg?.getAttribute('focusable')).toBe('false');
    });

    it('is 16 px unless a size is given', () => {
      const { container, rerender } = render(<Icon />);
      const box = () =>
        ['viewBox', 'width', 'height'].map((a) => container.firstElementChild?.getAttribute(a));
      expect(box()).toEqual(['0 0 24 24', '16', '16']);
      rerender(<Icon size={18} />);
      expect(box()).toEqual(['0 0 24 24', '18', '18']);
    });

    it('takes a class name', () => {
      const { container } = render(<Icon className="mark" />);
      expect(container.firstElementChild?.getAttribute('class')).toBe('mark');
    });

    it('is drawn in the colour of the text around it', () => {
      const { container } = render(<Icon />);
      const paint = ['fill', 'stroke', 'stroke-width'].map((a) =>
        container.firstElementChild?.getAttribute(a),
      );
      expect(paint).toEqual(
        SOLID.includes(name) ? ['currentColor', null, null] : ['none', 'currentColor', '2'],
      );
    });
  });
});

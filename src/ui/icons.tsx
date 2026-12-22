// The one icon set for the side panel, on a 24 unit grid. The shapes, the
// stroke and the size for each place are in docs/design/icons.md. All of them
// were drawn for Eves.
// Icons are hidden from assistive technology: the button or the text beside
// one carries the name.
import type { SVGProps } from 'react';

interface IconProps {
  /** Width and height in CSS pixels. */
  size?: number;
  className?: string;
}

function icon(d: string, paint: SVGProps<SVGSVGElement>) {
  return function Icon({ size = 16, className }: IconProps) {
    return (
      <svg
        viewBox="0 0 24 24"
        width={size}
        height={size}
        className={className}
        aria-hidden="true"
        focusable="false"
        {...paint}
      >
        <path d={d} />
      </svg>
    );
  };
}

const lineIcon = (d: string) =>
  icon(d, {
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 2,
    strokeLinecap: 'round',
    strokeLinejoin: 'round',
  });

const solidIcon = (d: string) => icon(d, { fill: 'currentColor' });

export const PlusIcon = lineIcon('M12 5v14M5 12h14');
export const FolderIcon = lineIcon(
  'M3 7a2 2 0 0 1 2-2h4l3 3h7a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z',
);
export const ClockIcon = lineIcon('M21 12a9 9 0 1 1-18 0a9 9 0 0 1 18 0zM12 7v5l3 2');
export const GearIcon = lineIcon(
  'M9.49 5.46L9.81 2.5A9.75 9.75 0 0 1 14.19 2.5L14.51 5.46A7 7 0 0 1 16.41 6.56L19.13 5.35A9.75 9.75 0 0 1 21.32 9.15L18.91 10.9A7 7 0 0 1 18.91 13.1L21.32 14.85A9.75 9.75 0 0 1 19.13 18.65L16.41 17.44A7 7 0 0 1 14.51 18.54L14.19 21.5A9.75 9.75 0 0 1 9.81 21.5L9.49 18.54A7 7 0 0 1 7.59 17.44L4.87 18.65A9.75 9.75 0 0 1 2.68 14.85L5.09 13.1A7 7 0 0 1 5.09 10.9L2.68 9.15A9.75 9.75 0 0 1 4.87 5.35L7.59 6.56A7 7 0 0 1 9.49 5.46ZM15 12a3 3 0 1 1-6 0a3 3 0 0 1 6 0z',
);
export const ArrowLeftIcon = lineIcon('M19 12H5M11 6l-6 6 6 6');
export const ArrowUpIcon = lineIcon('M12 19V5M6 11l6-6 6 6');
export const StopIcon = solidIcon(
  'M8 6h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2z',
);
export const PaperclipIcon = lineIcon(
  'M20.02 12.95L13.31 19.67A5.5 5.5 0 0 1 5.53 11.89L12.95 4.47A3.65 3.65 0 0 1 18.12 9.63L11.4 16.35A1.8 1.8 0 0 1 8.85 13.8L14.86 7.79',
);
export const CloseIcon = lineIcon('M6 6l12 12M18 6L6 18');
export const CheckIcon = lineIcon('M5 13l4 4L19 7');
/** Three quarters of a ring. It does not turn by itself. */
export const SpinnerIcon = lineIcon('M21 12a9 9 0 1 1-9-9');
export const ChevronRightIcon = lineIcon('M9 6l6 6-6 6');
export const ChevronDownIcon = lineIcon('M6 9l6 6 6-6');
/** A web page, or a text or PDF file. */
export const PageIcon = lineIcon(
  'M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8zM9 12h6M9 16h6',
);
export const ImageIcon = lineIcon(
  'M5 5h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2zM8 9.5h.01M4 18l8.5-7.5L20 17',
);
export const RecordIcon = solidIcon('M19 12a7 7 0 1 1-14 0a7 7 0 0 1 14 0z');

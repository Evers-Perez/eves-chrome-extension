import { execFileSync } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { inflateSync } from 'node:zlib';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

// The script writes next to itself, so each test runs a copy of it in a
// folder of its own.
let root: string;

const FILES = [
  'icon/16.png',
  'icon/32.png',
  'icon/48.png',
  'icon/96.png',
  'icon/128.png',
  'logo.png',
];

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'eves-icons-'));
  cpSync('scripts/generate-icons.mjs', join(root, 'scripts/generate-icons.mjs'));
  cpSync('assets', join(root, 'assets'), { recursive: true });
});

afterEach(() => {
  rmSync(root, { recursive: true, force: true });
});

const generate = () => execFileSync(process.execPath, [join(root, 'scripts/generate-icons.mjs')]);

type Pixel = [red: number, green: number, blue: number, alpha: number];

/** Reads a PNG the script wrote: 8-bit RGBA, one IDAT chunk, no row filters. */
function readIcon(file: string) {
  const png = readFileSync(join(root, 'public', file));
  const size = png.readUInt32BE(16);
  const idat = png.indexOf('IDAT');
  const rows = inflateSync(png.subarray(idat + 4, idat + 4 + png.readUInt32BE(idat - 4)));
  const pixel = (x: number, y: number): Pixel => {
    const at = y * (size * 4 + 1) + 1 + x * 4;
    return [...rows.subarray(at, at + 4)] as Pixel;
  };
  return { size, pixel };
}

/** The box around the light lettering, as distances from the icon's edges. */
function lettering({ size, pixel }: ReturnType<typeof readIcon>) {
  const xs: number[] = [];
  const ys: number[] = [];
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const [red, , , alpha] = pixel(x, y);
      if (alpha > 128 && red > 100) {
        xs.push(x);
        ys.push(y);
      }
    }
  }
  const box = {
    left: Math.min(...xs),
    right: size - 1 - Math.max(...xs),
    top: Math.min(...ys),
    bottom: size - 1 - Math.max(...ys),
  };
  return { ...box, width: size - box.left - box.right, height: size - box.top - box.bottom };
}

describe('generate-icons', () => {
  // The sizes come from docs/design/icons.md: 81% of the tile high, 67% wide.
  // An edge that covers part of a pixel may count or not, hence the 1 px.
  it.each([
    { size: 16, high: 13, wide: 11 },
    { size: 32, high: 26, wide: 21 },
  ])('fills the $size px icon with the centred "E"', ({ size, high, wide }) => {
    generate();
    const box = lettering(readIcon(`icon/${size}.png`));
    expect(Math.abs(box.height - high)).toBeLessThanOrEqual(1);
    expect(Math.abs(box.width - wide)).toBeLessThanOrEqual(1);
    expect(Math.abs(box.left - box.right)).toBeLessThanOrEqual(1);
    expect(Math.abs(box.top - box.bottom)).toBeLessThanOrEqual(1);
  });

  it.each([16, 32])('keeps the %i px icon on the green tile with clear corners', (size) => {
    generate();
    const { pixel } = readIcon(`icon/${size}.png`);
    const end = size - 1;
    for (const [x, y] of [
      [0, 0],
      [end, 0],
      [0, end],
      [end, end],
    ] as const) {
      expect(pixel(x, y)[3]).toBe(0);
    }
    expect(pixel(size / 2, 0)).toEqual([1, 46, 27, 255]);
  });

  it.each(['icon/48.png', 'icon/96.png', 'icon/128.png', 'logo.png'])(
    'keeps the whole wordmark in %s',
    (file) => {
      generate();
      const box = lettering(readIcon(file));
      expect(box.width).toBeGreaterThan(box.height * 1.5);
    },
  );

  it('leaves the committed icons as they are', () => {
    cpSync('public', join(root, 'public'), { recursive: true });
    generate();
    const changed = FILES.filter(
      (file) =>
        !readFileSync(join(root, 'public', file)).equals(readFileSync(join('public', file))),
    );
    expect(changed).toEqual([]);
  });

  it('replaces an icon file that is damaged', () => {
    generate();
    const icon = join(root, 'public/icon/16.png');
    const good = readFileSync(icon);
    writeFileSync(icon, good.subarray(0, good.length / 2));
    generate();
    expect(readFileSync(icon).equals(good)).toBe(true);
  });
});

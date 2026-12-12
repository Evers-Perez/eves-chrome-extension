// Draws the extension icon (a rounded square with a lowercase "e") as PNGs
// at every size the manifest needs. No image libraries: the PNG is encoded
// by hand with zlib, so the script runs on a bare Node install.
import { mkdirSync, writeFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';

const SIZES = [16, 32, 48, 96, 128];
const OUT_DIR = new URL('../public/icon/', import.meta.url);
const BG = [79, 70, 229]; // indigo
const FG = [255, 255, 255];
const SAMPLES = 4; // supersampling per axis, for anti-aliasing

function coverage(x, y) {
  // Coordinates are in a 0..1 unit square.
  const r = 0.22;
  const cx = Math.min(Math.max(x, r), 1 - r);
  const cy = Math.min(Math.max(y, r), 1 - r);
  const inBg = (x - cx) ** 2 + (y - cy) ** 2 <= r * r;
  if (!inBg) return { bg: 0, fg: 0 };

  // The "e": a ring with a horizontal bar and a gap at the lower right.
  const dx = x - 0.5;
  const dy = y - 0.5;
  const d = Math.hypot(dx, dy);
  const ring = d <= 0.3 && d >= 0.19;
  const angle = Math.atan2(dy, dx); // y grows downwards
  const gap = angle > 0.15 && angle < 0.95 && dy > 0;
  const bar = Math.abs(dy + 0.0) <= 0.05 && dx >= -0.28 && dx <= 0.28;
  return { bg: 1, fg: (ring && !gap) || bar ? 1 : 0 };
}

function render(size) {
  const pixels = Buffer.alloc(size * size * 4);
  for (let py = 0; py < size; py++) {
    for (let px = 0; px < size; px++) {
      let bg = 0;
      let fg = 0;
      for (let sy = 0; sy < SAMPLES; sy++) {
        for (let sx = 0; sx < SAMPLES; sx++) {
          const c = coverage(
            (px + (sx + 0.5) / SAMPLES) / size,
            (py + (sy + 0.5) / SAMPLES) / size,
          );
          bg += c.bg;
          fg += c.fg;
        }
      }
      const n = SAMPLES * SAMPLES;
      const alpha = bg / n;
      const mix = bg === 0 ? 0 : fg / bg;
      const i = (py * size + px) * 4;
      for (let ch = 0; ch < 3; ch++) {
        pixels[i + ch] = Math.round(BG[ch] * (1 - mix) + FG[ch] * mix);
      }
      pixels[i + 3] = Math.round(alpha * 255);
    }
  }
  return encodePng(size, pixels);
}

function crc32(buf) {
  let c = ~0;
  for (const byte of buf) {
    c ^= byte;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  return ~c >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}

function encodePng(size, rgba) {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(size, 0);
  header.writeUInt32BE(size, 4);
  header[8] = 8; // bit depth
  header[9] = 6; // RGBA
  const raw = Buffer.alloc(size * (size * 4 + 1));
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0; // filter: none
    rgba.copy(raw, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4);
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

mkdirSync(OUT_DIR, { recursive: true });
for (const size of SIZES) {
  writeFileSync(new URL(`${size}.png`, OUT_DIR), render(size));
}
console.log(`Wrote ${SIZES.length} icons to public/icon/`);

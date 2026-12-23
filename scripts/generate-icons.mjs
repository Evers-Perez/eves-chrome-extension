// Makes the extension's icons from the Eves logo (assets/eves-logo.png, a
// square RGB tile with black outside its rounded corners). The black corners
// become transparent, then the tile is scaled to every size the manifest
// needs. No image libraries: PNGs are decoded and encoded by hand with zlib,
// so the script runs on a bare Node install.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { deflateSync, inflateSync } from 'node:zlib';

const SOURCE = new URL('../assets/eves-logo.png', import.meta.url);
const ICON_DIR = new URL('../public/icon/', import.meta.url);
const LOGO_OUT = new URL('../public/logo.png', import.meta.url);
const SIZES = [16, 32, 48, 96, 128];
// The Chrome Web Store wants 128px icons drawn at 96×96 with 16px of
// transparent padding on each side; the smaller sizes fill their square.
const PADDING = { 128: 16 };
const LOGO_SIZE = 256; // public/logo.png: sharp at up to 128 CSS pixels on 2x screens
const FOREST = [1, 46, 27]; // the logo's background, #012e1b
// The tile's background varies by a few levels, so any green at least this
// bright counts as fully opaque.
const OPAQUE_GREEN = FOREST[1] - 3;
const CORNER = 0.27; // the rounded corners fit inside this share of the width
// At these sizes the wordmark is unreadable, so the icon is its "E" alone.
const MARK_SIZES = [16, 32];
// The square around the "E", as shares of the logo's width.
const MARK = { left: 0.07, top: 0.258, side: 0.48 };

function decodePng(buf) {
  let pos = 8;
  let width = 0;
  let height = 0;
  let colorType = 0;
  const idat = [];
  while (pos < buf.length) {
    const len = buf.readUInt32BE(pos);
    const type = buf.toString('ascii', pos + 4, pos + 8);
    const data = buf.subarray(pos + 8, pos + 8 + len);
    if (type === 'IHDR') {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      colorType = data[9];
      if (data[8] !== 8 || data[12] !== 0) throw new Error('Need an 8-bit, non-interlaced PNG');
    }
    if (type === 'IDAT') idat.push(data);
    pos += 12 + len;
  }
  const bpp = { 2: 3, 6: 4 }[colorType];
  if (!bpp) throw new Error('Need an RGB or RGBA PNG');
  const raw = inflateSync(Buffer.concat(idat));
  const stride = width * bpp;
  const out = Buffer.alloc(height * stride);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)];
    const line = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
    for (let x = 0; x < stride; x++) {
      const a = x >= bpp ? out[y * stride + x - bpp] : 0;
      const b = y > 0 ? out[(y - 1) * stride + x] : 0;
      const c = x >= bpp && y > 0 ? out[(y - 1) * stride + x - bpp] : 0;
      let v = line[x];
      if (filter === 1) v += a;
      else if (filter === 2) v += b;
      else if (filter === 3) v += (a + b) >> 1;
      else if (filter === 4) {
        const p = a + b - c;
        const pa = Math.abs(p - a);
        const pb = Math.abs(p - b);
        const pc = Math.abs(p - c);
        v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      }
      out[y * stride + x] = v & 255;
    }
  }
  // Return straight RGBA as floats in 0..1.
  const rgba = new Float64Array(width * height * 4);
  for (let i = 0; i < width * height; i++) {
    for (let ch = 0; ch < 3; ch++) rgba[i * 4 + ch] = out[i * bpp + ch] / 255;
    rgba[i * 4 + 3] = bpp === 4 ? out[i * bpp + 3] / 255 : 1;
  }
  return { width, height, rgba };
}

/** Turns the black outside the tile's rounded corners into transparency. */
function cutCorners({ width, height, rgba }) {
  const corner = Math.ceil(width * CORNER);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const nearX = x < corner || x >= width - corner;
      const nearY = y < corner || y >= height - corner;
      if (!nearX || !nearY) continue;
      // Only the forest background reaches the corners, blended with black
      // along the edge, so the green channel tells how much tile there is.
      const i = (y * width + x) * 4;
      const alpha = Math.min(1, (rgba[i + 1] * 255) / OPAQUE_GREEN);
      for (let ch = 0; ch < 3; ch++) rgba[i + ch] = FOREST[ch] / 255;
      rgba[i + 3] = alpha;
    }
  }
}

/** The right edge of the "E" at a height in the logo, clear of the "v". */
function markEdge(y) {
  if (y < 0.4147) return 0.4944;
  return y < 0.5183 ? 0.4123 : 0.4362;
}

/** The "E" alone on the tile, for the sizes where the wordmark is unreadable. */
function markTile(logo) {
  const size = Math.round(MARK.side * logo.width);
  const left = Math.round(MARK.left * logo.width);
  const top = Math.round(MARK.top * logo.width);
  const rgba = new Float64Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const o = (y * size + x) * 4;
      const from = ((top + y) * logo.width + left + x) * 4;
      const keep = (left + x) / logo.width < markEdge((top + y) / logo.width);
      for (let ch = 0; ch < 3; ch++) rgba[o + ch] = keep ? logo.rgba[from + ch] : FOREST[ch] / 255;
      // The rounded corners of the whole tile, scaled to the window.
      const cx = Math.floor(((x + 0.5) / size) * logo.width);
      const cy = Math.floor(((y + 0.5) / size) * logo.width);
      rgba[o + 3] = logo.rgba[(cy * logo.width + cx) * 4 + 3];
    }
  }
  return { width: size, height: size, rgba };
}

/** Area-averaged scaling (with premultiplied alpha) into a padded square. */
function resize(src, size, padding = 0) {
  const inner = size - padding * 2;
  const out = new Float64Array(size * size * 4);
  const scale = src.width / inner;
  for (let oy = 0; oy < inner; oy++) {
    const y0 = oy * scale;
    const y1 = y0 + scale;
    for (let ox = 0; ox < inner; ox++) {
      const x0 = ox * scale;
      const x1 = x0 + scale;
      const sum = [0, 0, 0, 0];
      let area = 0;
      for (let sy = Math.floor(y0); sy < Math.ceil(y1); sy++) {
        const wy = Math.min(y1, sy + 1) - Math.max(y0, sy);
        for (let sx = Math.floor(x0); sx < Math.ceil(x1); sx++) {
          const w = wy * (Math.min(x1, sx + 1) - Math.max(x0, sx));
          const i = (sy * src.width + sx) * 4;
          const a = src.rgba[i + 3];
          for (let ch = 0; ch < 3; ch++) sum[ch] += src.rgba[i + ch] * a * w;
          sum[3] += a * w;
          area += w;
        }
      }
      const o = ((oy + padding) * size + ox + padding) * 4;
      const alpha = sum[3] / area;
      for (let ch = 0; ch < 3; ch++) out[o + ch] = sum[3] > 0 ? sum[ch] / sum[3] : 0;
      out[o + 3] = alpha;
    }
  }
  return encodePng(size, out);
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
    for (let i = 0; i < size * 4; i++) {
      raw[y * (size * 4 + 1) + 1 + i] = Math.round(rgba[y * size * 4 + i] * 255);
    }
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

/** Whether the file at `url` already shows the same pixels as `png`. */
function showsSamePixels(url, png) {
  try {
    const old = decodePng(readFileSync(url));
    const next = decodePng(png);
    return (
      old.width === next.width &&
      old.height === next.height &&
      old.rgba.every((value, i) => value === next.rgba[i])
    );
  } catch {
    return false; // missing, damaged, or a kind of PNG this script doesn't write
  }
}

/**
 * Writes a PNG unless the file already shows it. Node versions compress
 * differently, so without the check a new version would change every file.
 */
function writePng(url, png) {
  if (!showsSamePixels(url, png)) writeFileSync(url, png);
}

const logo = decodePng(readFileSync(SOURCE));
cutCorners(logo);
const mark = markTile(logo);
mkdirSync(ICON_DIR, { recursive: true });
for (const size of SIZES) {
  const tile = MARK_SIZES.includes(size) ? mark : logo;
  writePng(new URL(`${size}.png`, ICON_DIR), resize(tile, size, PADDING[size]));
}
// The full tile, unpadded, for the pages to show as a logo.
writePng(LOGO_OUT, resize(logo, LOGO_SIZE));
console.log(`${SIZES.length} icons in public/icon/ and public/logo.png are up to date`);

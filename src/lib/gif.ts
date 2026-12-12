// A small GIF89a encoder for screen recordings. One global palette of up to
// 256 colours is chosen by popularity over all frames (screens are mostly flat
// colours, so this beats a fixed palette), then each pixel maps to its nearest
// palette entry and is LZW-compressed.

export interface GifFrame {
  /** RGBA pixels, width * height * 4 bytes. */
  rgba: Uint8ClampedArray;
  /** How long the frame shows, in milliseconds. */
  delayMs: number;
}

/** 15-bit colour key: 5 bits per channel. */
function key(r: number, g: number, b: number): number {
  return ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3);
}

/** Picks up to 256 colours: the most common 15-bit bins, averaged. */
export function buildPalette(frames: Iterable<Uint8ClampedArray>): Uint8Array {
  const count = new Uint32Array(32768);
  const sumR = new Float64Array(32768);
  const sumG = new Float64Array(32768);
  const sumB = new Float64Array(32768);
  for (const rgba of frames) {
    // Every other pixel is plenty for choosing colours.
    for (let i = 0; i < rgba.length; i += 8) {
      const r = rgba[i] ?? 0;
      const g = rgba[i + 1] ?? 0;
      const b = rgba[i + 2] ?? 0;
      const k = key(r, g, b);
      count[k] = (count[k] ?? 0) + 1;
      sumR[k] = (sumR[k] ?? 0) + r;
      sumG[k] = (sumG[k] ?? 0) + g;
      sumB[k] = (sumB[k] ?? 0) + b;
    }
  }
  const used: number[] = [];
  for (let k = 0; k < 32768; k++) if (count[k]) used.push(k);
  used.sort((a, b) => (count[b] ?? 0) - (count[a] ?? 0));
  const chosen = used.slice(0, 256);
  const palette = new Uint8Array(256 * 3);
  chosen.forEach((k, i) => {
    const n = count[k] ?? 1;
    palette[i * 3] = Math.round((sumR[k] ?? 0) / n);
    palette[i * 3 + 1] = Math.round((sumG[k] ?? 0) / n);
    palette[i * 3 + 2] = Math.round((sumB[k] ?? 0) / n);
  });
  return palette.subarray(0, Math.max(chosen.length, 2) * 3);
}

/** Maps pixels to palette indices, caching the nearest entry per 15-bit colour. */
export function makeIndexer(palette: Uint8Array): (rgba: Uint8ClampedArray) => Uint8Array {
  const size = palette.length / 3;
  const cache = new Int16Array(32768).fill(-1);
  const nearest = (k: number): number => {
    const r = ((k >> 10) & 31) * 8 + 4;
    const g = ((k >> 5) & 31) * 8 + 4;
    const b = (k & 31) * 8 + 4;
    let best = 0;
    let bestDist = Infinity;
    for (let i = 0; i < size; i++) {
      const dr = (palette[i * 3] ?? 0) - r;
      const dg = (palette[i * 3 + 1] ?? 0) - g;
      const db = (palette[i * 3 + 2] ?? 0) - b;
      const d = 2 * dr * dr + 4 * dg * dg + 3 * db * db;
      if (d < bestDist) {
        bestDist = d;
        best = i;
      }
    }
    return best;
  };
  return (rgba) => {
    const out = new Uint8Array(rgba.length / 4);
    for (let p = 0; p < out.length; p++) {
      const k = key(rgba[p * 4] ?? 0, rgba[p * 4 + 1] ?? 0, rgba[p * 4 + 2] ?? 0);
      let index = cache[k] ?? -1;
      if (index < 0) {
        index = nearest(k);
        cache[k] = index;
      }
      out[p] = index;
    }
    return out;
  };
}

class ByteWriter {
  private chunks: Uint8Array[] = [];
  private current = new Uint8Array(65536);
  private length = 0;

  byte(b: number): void {
    if (this.length === this.current.length) {
      this.chunks.push(this.current);
      this.current = new Uint8Array(65536);
      this.length = 0;
    }
    this.current[this.length++] = b;
  }

  bytes(list: Iterable<number>): void {
    for (const b of list) this.byte(b);
  }

  short(n: number): void {
    this.byte(n & 0xff);
    this.byte((n >> 8) & 0xff);
  }

  ascii(text: string): void {
    for (let i = 0; i < text.length; i++) this.byte(text.charCodeAt(i));
  }

  result(): Uint8Array {
    const all = [...this.chunks, this.current.subarray(0, this.length)];
    const out = new Uint8Array(all.reduce((n, c) => n + c.length, 0));
    let offset = 0;
    for (const c of all) {
      out.set(c, offset);
      offset += c.length;
    }
    return out;
  }
}

/** LZW-compresses palette indices as GIF image data (min code size 8). */
export function lzw(indices: Uint8Array, out: ByteWriter): void {
  const minCodeSize = 8;
  const clear = 1 << minCodeSize;
  const end = clear + 1;
  out.byte(minCodeSize);

  const block: number[] = [];
  const flushBlock = () => {
    if (block.length === 0) return;
    out.byte(block.length);
    out.bytes(block);
    block.length = 0;
  };
  let bitBuffer = 0;
  let bitCount = 0;
  let codeSize = minCodeSize + 1;
  const emit = (code: number) => {
    bitBuffer |= code << bitCount;
    bitCount += codeSize;
    while (bitCount >= 8) {
      block.push(bitBuffer & 0xff);
      if (block.length === 255) flushBlock();
      bitBuffer >>>= 8;
      bitCount -= 8;
    }
  };

  let dict = new Map<number, number>();
  let next = end + 1;
  emit(clear);
  let prefix = indices[0] ?? 0;
  for (let i = 1; i < indices.length; i++) {
    const c = indices[i] ?? 0;
    const k = (prefix << 8) | c;
    const found = dict.get(k);
    if (found !== undefined) {
      prefix = found;
      continue;
    }
    emit(prefix);
    if (next < 4096) {
      dict.set(k, next++);
      // The decoder grows its code size one code later than we add it.
      if (next > 1 << codeSize && codeSize < 12) codeSize++;
    } else {
      emit(clear);
      dict = new Map();
      next = end + 1;
      codeSize = minCodeSize + 1;
    }
    prefix = c;
  }
  emit(prefix);
  emit(end);
  if (bitCount > 0) block.push(bitBuffer & 0xff);
  flushBlock();
  out.byte(0);
}

/**
 * Encodes frames as an animated GIF that loops. Frames are given as a function
 * so callers can decode them one at a time; it is called twice per frame.
 */
export async function encodeGif(
  width: number,
  height: number,
  frameCount: number,
  getFrame: (index: number) => Promise<GifFrame>,
): Promise<Uint8Array> {
  async function* all() {
    for (let i = 0; i < frameCount; i++) yield (await getFrame(i)).rgba;
  }
  const sample: Uint8ClampedArray[] = [];
  for await (const rgba of all()) sample.push(rgba);
  const palette = buildPalette(sample);
  sample.length = 0;
  const indexOf = makeIndexer(palette);

  // Table size must be a power of two, at least 2.
  let bits = 1;
  while (1 << bits < palette.length / 3) bits++;
  const table = new Uint8Array((1 << bits) * 3);
  table.set(palette);

  const out = new ByteWriter();
  out.ascii('GIF89a');
  out.short(width);
  out.short(height);
  out.byte(0x80 | ((bits - 1) << 4) | (bits - 1));
  out.byte(0);
  out.byte(0);
  out.bytes(table);
  // Loop forever (NETSCAPE2.0 application extension).
  out.bytes([0x21, 0xff, 0x0b]);
  out.ascii('NETSCAPE2.0');
  out.bytes([0x03, 0x01, 0x00, 0x00, 0x00]);

  for (let i = 0; i < frameCount; i++) {
    const frame = await getFrame(i);
    out.bytes([0x21, 0xf9, 0x04, 0x00]);
    out.short(Math.max(2, Math.round(frame.delayMs / 10)));
    out.bytes([0x00, 0x00]);
    out.byte(0x2c);
    out.short(0);
    out.short(0);
    out.short(width);
    out.short(height);
    out.byte(0);
    lzw(indexOf(frame.rgba), out);
  }
  out.byte(0x3b);
  return out.result();
}

export { ByteWriter };

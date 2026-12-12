import { describe, expect, it } from 'vitest';
import { buildPalette, ByteWriter, encodeGif, lzw, makeIndexer } from '../../../src/lib/gif.ts';

/** A minimal GIF LZW decoder, to check the encoder round-trips. */
function lzwDecode(data: Uint8Array, offset: number): { indices: number[]; end: number } {
  const minCodeSize = data[offset] ?? 0;
  let pos = offset + 1;
  const bytes: number[] = [];
  for (;;) {
    const len = data[pos++] ?? 0;
    if (len === 0) break;
    for (let i = 0; i < len; i++) bytes.push(data[pos++] ?? 0);
  }
  const clear = 1 << minCodeSize;
  const end = clear + 1;
  let codeSize = minCodeSize + 1;
  let dict: number[][] = [];
  const reset = () => {
    dict = [];
    for (let i = 0; i < clear; i++) dict.push([i]);
    dict.push([], []);
    codeSize = minCodeSize + 1;
  };
  reset();
  const out: number[] = [];
  let bit = 0;
  let prev: number[] | null = null;
  for (;;) {
    let code = 0;
    for (let i = 0; i < codeSize; i++, bit++) {
      code |= (((bytes[bit >> 3] ?? 0) >> (bit & 7)) & 1) << i;
    }
    if (code === clear) {
      reset();
      prev = null;
      continue;
    }
    if (code === end) break;
    let entry: number[];
    const known = dict[code];
    if (known && code < dict.length) entry = known;
    else if (prev) entry = [...prev, prev[0] ?? 0];
    else throw new Error('bad code');
    out.push(...entry);
    if (prev && dict.length < 4096) dict.push([...prev, entry[0] ?? 0]);
    if (dict.length === 1 << codeSize && codeSize < 12) codeSize++;
    prev = entry;
  }
  return { indices: out, end: pos };
}

describe('lzw', () => {
  it('round-trips repetitive and random data, past the 4096-code limit', () => {
    let seed = 7;
    const random = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) % 256;
    const input = new Uint8Array(60_000);
    for (let i = 0; i < input.length; i++) input[i] = i < 20_000 ? i % 3 : random();
    const w = new ByteWriter();
    lzw(input, w);
    expect(lzwDecode(w.result(), 0).indices).toEqual([...input]);
  });

  it('round-trips screen-like frames: long flat runs with a few details', () => {
    const w = 640;
    const h = 388;
    const input = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        input[y * w + x] = y > h - 28 ? 1 : x < 3 || (y % 50 === 0 && x < 200) ? 2 : 0;
      }
    }
    const out = new ByteWriter();
    lzw(input, out);
    const decoded = lzwDecode(out.result(), 0).indices;
    expect(decoded.length).toBe(input.length);
    expect(decoded).toEqual([...input]);
  });
});

describe('palette', () => {
  it('keeps the most common colours and maps pixels to them', () => {
    const rgba = new Uint8ClampedArray([
      255, 255, 255, 255, 255, 255, 255, 255, 0, 0, 255, 255, 0, 0, 255, 255,
    ]);
    const palette = buildPalette([rgba]);
    const index = makeIndexer(palette)(rgba);
    const colour = (i: number) => [...palette.subarray(i * 3, i * 3 + 3)];
    expect(colour(index[0] ?? 0)).toEqual([255, 255, 255]);
    expect(colour(index[2] ?? 0)).toEqual([0, 0, 255]);
  });
});

describe('encodeGif', () => {
  it('writes a looping GIF89a whose frames decode to the input colours', async () => {
    const w = 4;
    const h = 2;
    const frame = (r: number) => {
      const rgba = new Uint8ClampedArray(w * h * 4);
      for (let p = 0; p < w * h; p++) rgba.set([p < 4 ? r : 0, 0, p < 4 ? 0 : 200, 255], p * 4);
      return rgba;
    };
    const frames = [frame(255), frame(128)];
    const gif = await encodeGif(w, h, 2, (i) =>
      Promise.resolve({ rgba: frames[i] ?? frame(0), delayMs: 500 }),
    );
    expect(new TextDecoder().decode(gif.subarray(0, 6))).toBe('GIF89a');
    expect(gif[6]).toBe(4);
    expect(gif[8]).toBe(2);
    expect(gif.at(-1)).toBe(0x3b);
    expect(new TextDecoder().decode(gif)).toContain('NETSCAPE2.0');

    const packed = gif[10] ?? 0;
    const tableSize = 2 << (packed & 7);
    const table = gif.subarray(13, 13 + tableSize * 3);
    // Skip the header, the table and the 19-byte loop extension.
    let pos = 13 + tableSize * 3 + 19;
    for (const source of frames) {
      expect(gif[pos]).toBe(0x21);
      expect((gif[pos + 4] ?? 0) | ((gif[pos + 5] ?? 0) << 8)).toBe(50);
      pos += 8;
      expect(gif[pos]).toBe(0x2c);
      pos += 10;
      const { indices, end } = lzwDecode(gif, pos);
      pos = end;
      const pixels = indices.map((i) => [...table.subarray(i * 3, i * 3 + 3)]);
      expect(pixels).toEqual(
        Array.from({ length: w * h }, (_, p) => [...source.subarray(p * 4, p * 4 + 3)]),
      );
    }
  });
});

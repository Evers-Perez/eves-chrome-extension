import { deflateRawSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { crc32, readZip, writeZip, ZipError } from '../../../src/skills/zip.ts';

const text = (s: string) => new TextEncoder().encode(s);
const decode = (b: Uint8Array) => new TextDecoder().decode(b);

describe('zip', () => {
  it('computes the standard CRC-32', () => {
    expect(crc32(text('123456789'))).toBe(0xcbf43926);
  });

  it('reads back what it writes, with UTF-8 names', async () => {
    const zip = writeZip([
      { path: 'tone/SKILL.md', data: text('---\nname: tone\n---\nHi') },
      { path: 'tone/reference/café.md', data: text('crème') },
    ]);
    const entries = await readZip(zip);
    expect(entries.map((e) => [e.path, decode(e.data)])).toEqual([
      ['tone/SKILL.md', '---\nname: tone\n---\nHi'],
      ['tone/reference/café.md', 'crème'],
    ]);
  });

  it('reads deflated entries, as most zip tools write them', async () => {
    const body = text('hello hello hello hello');
    const packed = deflateRawSync(body);
    const zip = writeZip([{ path: 'a.txt', data: packed }]);
    // Mark the entry as deflated, with its real size, in both headers.
    const view = new DataView(zip.buffer);
    view.setUint16(8, 8, true);
    view.setUint32(22, body.length, true);
    const central = zip.length - 22 - (46 + 'a.txt'.length);
    view.setUint16(central + 10, 8, true);
    view.setUint32(central + 24, body.length, true);
    const [entry] = await readZip(zip);
    expect(entry && decode(entry.data)).toBe('hello hello hello hello');
  });

  it('refuses files that are not zips', async () => {
    await expect(readZip(text('just text'))).rejects.toThrow(ZipError);
  });
});

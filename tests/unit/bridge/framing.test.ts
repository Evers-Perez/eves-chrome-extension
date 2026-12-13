import { describe, expect, it } from 'vitest';
import { encodeLine, encodeNative, LineReader, NativeReader } from '../../../bridge/framing.ts';

describe('native messaging framing', () => {
  it('reads messages split across chunks and several in one chunk', () => {
    const a = encodeNative({ type: 'ready', version: '1.0.0' });
    const b = encodeNative({ id: '1:2', text: 'héllo' });
    const all = Buffer.concat([a, b]);
    const reader = new NativeReader();
    expect(reader.push(all.subarray(0, 3))).toEqual([]);
    expect(reader.push(all.subarray(3, a.length + 5))).toEqual([
      { type: 'ready', version: '1.0.0' },
    ]);
    expect(reader.push(all.subarray(a.length + 5))).toEqual([{ id: '1:2', text: 'héllo' }]);
  });

  it('prefixes the UTF-8 byte length, not the character count', () => {
    const frame = encodeNative('é');
    expect(frame.readUInt32LE(0)).toBe(Buffer.byteLength('"é"'));
  });
});

describe('line framing', () => {
  it('splits JSON lines and skips garbage', () => {
    const reader = new LineReader();
    expect(reader.push(`${encodeLine({ a: 1 })}not json\n{"b":`)).toEqual([{ a: 1 }]);
    expect(reader.push('2}\n')).toEqual([{ b: 2 }]);
  });
});

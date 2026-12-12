import { describe, expect, it } from 'vitest';
import { readSseData } from '../../../src/providers/sse.ts';

function streamOf(...chunks: string[]): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  return new ReadableStream({
    start(controller) {
      for (const c of chunks) controller.enqueue(encoder.encode(c));
      controller.close();
    },
  });
}

async function collect(stream: ReadableStream<Uint8Array>): Promise<string[]> {
  const out: string[] = [];
  for await (const d of readSseData(stream)) out.push(d);
  return out;
}

describe('readSseData', () => {
  it('yields the data of each event', async () => {
    expect(await collect(streamOf('data: a\n\ndata: b\n\n'))).toEqual(['a', 'b']);
  });

  it('joins events split across chunks', async () => {
    expect(await collect(streamOf('da', 'ta: {"x"', ':1}\n', '\ndata: [DONE]\n\n'))).toEqual([
      '{"x":1}',
      '[DONE]',
    ]);
  });

  it('handles CRLF, comments, other fields and multi-line data', async () => {
    const text = ': keep-alive\r\nevent: message\r\ndata: one\r\ndata: two\r\n\r\n';
    expect(await collect(streamOf(text))).toEqual(['one\ntwo']);
  });

  it('yields a final event that lacks the trailing blank line', async () => {
    expect(await collect(streamOf('data: a\n\ndata: last'))).toEqual(['a', 'last']);
  });

  it('accepts data fields without a space after the colon', async () => {
    expect(await collect(streamOf('data:x\n\n'))).toEqual(['x']);
  });
});

// Chrome's native messaging framing (a 32-bit length in native byte order,
// then UTF-8 JSON) and newline-delimited JSON for the socket.
import { endianness } from 'node:os';

const LE = endianness() === 'LE';

export function encodeNative(message: unknown): Buffer {
  const body = Buffer.from(JSON.stringify(message), 'utf8');
  const header = Buffer.alloc(4);
  if (LE) header.writeUInt32LE(body.length, 0);
  else header.writeUInt32BE(body.length, 0);
  return Buffer.concat([header, body]);
}

/** Collects stdin chunks and yields whole messages. */
export class NativeReader {
  private buffer = Buffer.alloc(0);

  push(chunk: Buffer): unknown[] {
    this.buffer = Buffer.concat([this.buffer, chunk]);
    const messages: unknown[] = [];
    while (this.buffer.length >= 4) {
      const length = LE ? this.buffer.readUInt32LE(0) : this.buffer.readUInt32BE(0);
      if (this.buffer.length < 4 + length) break;
      messages.push(JSON.parse(this.buffer.subarray(4, 4 + length).toString('utf8')));
      this.buffer = this.buffer.subarray(4 + length);
    }
    return messages;
  }
}

export function encodeLine(message: unknown): string {
  return `${JSON.stringify(message)}\n`;
}

/** Splits a stream into JSON lines; lines that are not JSON are skipped. */
export class LineReader {
  private pending = '';

  push(chunk: Buffer | string): unknown[] {
    this.pending += chunk.toString();
    const lines = this.pending.split('\n');
    this.pending = lines.pop() ?? '';
    const messages: unknown[] = [];
    for (const line of lines) {
      if (!line.trim()) continue;
      try {
        messages.push(JSON.parse(line));
      } catch {
        // Ignore garbage rather than drop the connection.
      }
    }
    return messages;
  }
}

// The MCP server's connection to the native host, over the bridge socket.
import { existsSync, readFileSync } from 'node:fs';
import { createConnection, type Socket } from 'node:net';
import type { BridgeRequest, BridgeResponse } from '../src/bridge/protocol.ts';
import { encodeLine, LineReader } from './framing.ts';
import { socketPath, tokenPath } from './paths.ts';

export class BridgeUnavailable extends Error {
  constructor(detail?: string) {
    super(
      'Eves is not reachable. Open Chrome with Eves installed and turn on "Let other apps use the browser through Eves" in its settings.' +
        (detail ? ` (${detail})` : ''),
    );
    this.name = 'BridgeUnavailable';
  }
}

type RequestBody = BridgeRequest extends infer R
  ? R extends unknown
    ? Omit<R, 'id'>
    : never
  : never;

interface Pending {
  resolve: (response: BridgeResponse) => void;
  reject: (error: Error) => void;
  timer: ReturnType<typeof setTimeout>;
}

export class BridgeClient {
  private socket: Promise<Socket> | undefined;
  private readonly pending = new Map<string, Pending>();
  private seq = 0;

  constructor(
    private readonly dir: string,
    private readonly name: string,
    /** Tool calls can wait for the user's approval (up to 10 minutes). */
    private readonly timeoutMs = 11 * 60_000,
  ) {}

  private connect(): Promise<Socket> {
    const tokenFile = tokenPath(this.dir);
    if (!existsSync(tokenFile)) {
      return Promise.reject(new BridgeUnavailable('run "eves-bridge install" first'));
    }
    const token = readFileSync(tokenFile, 'utf8').trim();
    return new Promise<Socket>((resolve, reject) => {
      const socket = createConnection(socketPath(this.dir));
      const reader = new LineReader();
      let welcomed = false;
      socket.once('error', (err: NodeJS.ErrnoException) => {
        if (!welcomed) reject(new BridgeUnavailable(err.code));
      });
      socket.on('data', (chunk) => {
        for (const message of reader.push(chunk)) {
          const m = message as { type?: string; id?: string; message?: string };
          if (!welcomed) {
            if (m.type === 'welcome') {
              welcomed = true;
              resolve(socket);
            } else {
              reject(new BridgeUnavailable(m.message ?? 'refused'));
              socket.destroy();
            }
            continue;
          }
          if (typeof m.id !== 'string') continue;
          const waiting = this.pending.get(m.id);
          if (!waiting) continue;
          this.pending.delete(m.id);
          clearTimeout(waiting.timer);
          waiting.resolve(message as BridgeResponse);
        }
      });
      socket.on('close', () => {
        this.socket = undefined;
        for (const [id, waiting] of this.pending) {
          clearTimeout(waiting.timer);
          waiting.reject(new BridgeUnavailable('the browser closed the bridge'));
          this.pending.delete(id);
        }
      });
      socket.write(encodeLine({ type: 'hello', token, client: this.name }));
    });
  }

  async request(body: RequestBody): Promise<BridgeResponse> {
    this.socket ??= this.connect().catch((err: unknown) => {
      this.socket = undefined;
      throw err;
    });
    const socket = await this.socket;
    const id = String(++this.seq);
    return new Promise<BridgeResponse>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error('Eves did not answer in time.'));
      }, this.timeoutMs);
      this.pending.set(id, { resolve, reject, timer });
      socket.write(encodeLine({ ...body, id }));
    });
  }

  close(): void {
    void this.socket?.then((s) => s.destroy()).catch(() => undefined);
  }
}

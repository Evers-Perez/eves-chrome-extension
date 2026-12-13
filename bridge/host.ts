// The native messaging host. Chrome starts it when Eves turns the bridge on
// and stops it (by closing stdin) when Eves lets go. It listens on the bridge
// socket and relays requests from MCP servers to Eves and the answers back.
import { timingSafeEqual } from 'node:crypto';
import { chmodSync, existsSync, readFileSync, rmSync } from 'node:fs';
import { createConnection, createServer, type Socket } from 'node:net';
import {
  isBridgeRequest,
  type BridgeHelloReply,
  type BridgeResponse,
  type HostEvent,
} from '../src/bridge/protocol.ts';
import { encodeLine, encodeNative, LineReader, NativeReader } from './framing.ts';
import { socketPath, tokenPath } from './paths.ts';

/** Chrome refuses messages from a host above 1 MB. */
const MAX_TO_CHROME = 1024 * 1024;

export interface HostOptions {
  dir: string;
  input: NodeJS.ReadableStream;
  output: NodeJS.WritableStream;
  version: string;
  platform?: NodeJS.Platform;
}

function sameToken(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

/** Whether something already answers on the socket (another browser profile's host). */
function isAlive(path: string): Promise<boolean> {
  return new Promise((resolve) => {
    const probe = createConnection(path);
    probe.once('connect', () => {
      probe.destroy();
      resolve(true);
    });
    probe.once('error', () => {
      resolve(false);
    });
  });
}

interface Client {
  socket: Socket;
  name: string;
}

/** Runs until Chrome closes stdin. */
export async function runHost(options: HostOptions): Promise<void> {
  const platform = options.platform ?? process.platform;
  const toChrome = (message: HostEvent | Record<string, unknown>) => {
    options.output.write(encodeNative(message));
  };

  const clients = new Map<number, Client>();
  let nextClient = 1;
  const announce = () => {
    toChrome({ type: 'clients', names: [...clients.values()].map((c) => c.name) });
  };

  let server: ReturnType<typeof createServer> | undefined;
  const path = socketPath(options.dir, platform);
  const token = existsSync(tokenPath(options.dir))
    ? readFileSync(tokenPath(options.dir), 'utf8').trim()
    : '';

  if (!token) {
    toChrome({
      type: 'busy',
      message: 'The bridge has no token. Run "eves-bridge install" again.',
    });
  } else if (platform !== 'win32' && existsSync(path) && (await isAlive(path))) {
    toChrome({
      type: 'busy',
      message: 'Another browser profile is already serving the bridge.',
    });
  } else {
    if (platform !== 'win32') rmSync(path, { force: true });
    server = createServer((socket) => {
      const id = nextClient++;
      const reader = new LineReader();
      let client: Client | undefined;
      const reply = (message: BridgeHelloReply | BridgeResponse) => {
        socket.write(encodeLine(message));
      };
      socket.on('data', (chunk) => {
        for (const message of reader.push(chunk)) {
          if (!client) {
            const hello = message as { type?: unknown; token?: unknown; client?: unknown };
            if (
              hello.type !== 'hello' ||
              typeof hello.token !== 'string' ||
              !sameToken(hello.token, token)
            ) {
              reply({ type: 'refused', message: 'Wrong bridge token.' });
              socket.end();
              return;
            }
            client = {
              socket,
              name: typeof hello.client === 'string' ? hello.client.slice(0, 80) : 'unknown',
            };
            clients.set(id, client);
            reply({ type: 'welcome' });
            announce();
            continue;
          }
          if (!isBridgeRequest(message)) continue;
          const forwarded = { ...message, id: `${String(id)}:${message.id}` };
          if (JSON.stringify(forwarded).length > MAX_TO_CHROME) {
            reply({ id: message.id, type: 'error', message: 'The request is too large.' });
            continue;
          }
          toChrome(forwarded);
        }
      });
      const drop = () => {
        if (clients.delete(id)) announce();
      };
      socket.on('close', drop);
      socket.on('error', drop);
    });
    await new Promise<void>((resolve, reject) => {
      server?.once('error', reject);
      server?.listen(path, () => {
        resolve();
      });
    });
    if (platform !== 'win32') chmodSync(path, 0o600);
    toChrome({ type: 'ready', version: options.version });
  }

  // Answers from Eves go back to the client that asked.
  const native = new NativeReader();
  options.input.on('data', (chunk: Buffer) => {
    for (const message of native.push(chunk)) {
      const m = message as { id?: unknown };
      if (typeof m.id !== 'string') continue;
      const at = m.id.indexOf(':');
      const client = clients.get(Number(m.id.slice(0, at)));
      client?.socket.write(encodeLine({ ...m, id: m.id.slice(at + 1) }));
    }
  });

  await new Promise<void>((resolve) => {
    options.input.once('end', resolve);
    options.input.once('close', resolve);
  });
  for (const client of clients.values()) client.socket.destroy();
  await new Promise<void>((resolve) => {
    if (!server) {
      resolve();
      return;
    }
    server.close(() => {
      resolve();
    });
  });
  if (platform !== 'win32') rmSync(path, { force: true });
}

// The host, the socket client and the MCP server together, with a fake Eves
// on the native messaging side and a real MCP client on top.
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PassThrough } from 'node:stream';
import { Client } from '@modelcontextprotocol/client';
import { InMemoryTransport } from '@modelcontextprotocol/server';
import { afterEach, describe, expect, it } from 'vitest';
import { BridgeClient, BridgeUnavailable } from '../../../bridge/client.ts';
import { encodeNative, NativeReader } from '../../../bridge/framing.ts';
import { runHost } from '../../../bridge/host.ts';
import { runMcp } from '../../../bridge/mcp.ts';
import type { BridgeRequest, BridgeResponse } from '../../../src/bridge/protocol.ts';

const TOOLS = [
  {
    name: 'read_page',
    description: 'Outline the page.',
    inputSchema: { type: 'object', properties: { filter: { type: 'string' } } },
  },
  {
    name: 'screenshot',
    description: 'Capture the tab.',
    inputSchema: { type: 'object', properties: {} },
  },
];

/** A stand-in for the extension: answers requests and records host events. */
function fakeEves(answer: (request: BridgeRequest) => Omit<BridgeResponse, 'id'>) {
  const toHost = new PassThrough();
  const fromHost = new PassThrough();
  const events: unknown[] = [];
  const reader = new NativeReader();
  fromHost.on('data', (chunk: Buffer) => {
    for (const message of reader.push(chunk)) {
      const m = message as BridgeRequest | { type: string };
      if ('id' in m) toHost.write(encodeNative({ ...answer(m), id: m.id }));
      else events.push(m);
    }
  });
  return { toHost, fromHost, events };
}

function bridgeFolder(): string {
  const dir = mkdtempSync(join(tmpdir(), 'eves-b-'));
  writeFileSync(join(dir, 'token'), 'secret-token');
  return dir;
}

const stops: (() => Promise<unknown>)[] = [];
afterEach(async () => {
  await Promise.all(stops.splice(0).map((stop) => stop()));
});

function startHost(dir: string, eves: ReturnType<typeof fakeEves>) {
  const done = runHost({ dir, input: eves.toHost, output: eves.fromHost, version: '9.9.9' });
  stops.push(() => {
    eves.toHost.end();
    return done;
  });
  return done;
}

const until = async (check: () => boolean) => {
  for (let i = 0; i < 100 && !check(); i++) await new Promise((r) => setTimeout(r, 20));
  expect(check()).toBe(true);
};

describe('bridge relay', () => {
  it('relays requests to Eves and answers back to the right client', async () => {
    const dir = bridgeFolder();
    const eves = fakeEves((request) =>
      request.type === 'list'
        ? { type: 'tools', tools: TOOLS }
        : { type: 'result', text: `ran ${request.name} with ${JSON.stringify(request.args)}` },
    );
    void startHost(dir, eves);
    await until(() => eves.events.some((e) => (e as { type: string }).type === 'ready'));

    const a = new BridgeClient(dir, 'agent-a');
    const b = new BridgeClient(dir, 'agent-b');
    stops.push(() => {
      a.close();
      b.close();
      return Promise.resolve();
    });
    const [ra, rb] = await Promise.all([
      a.request({ type: 'call', name: 'read_page', args: { filter: 'all' } }),
      b.request({ type: 'list' }),
    ]);
    expect(ra).toEqual({ id: '1', type: 'result', text: 'ran read_page with {"filter":"all"}' });
    expect(rb).toMatchObject({ type: 'tools', tools: TOOLS });
    expect(eves.events).toContainEqual({ type: 'clients', names: ['agent-a', 'agent-b'] });
  });

  it('refuses a client with the wrong token', async () => {
    const dir = bridgeFolder();
    const eves = fakeEves(() => ({ type: 'tools', tools: [] }));
    void startHost(dir, eves);
    await until(() => eves.events.length > 0);
    writeFileSync(join(dir, 'token'), 'wrong');
    const client = new BridgeClient(dir, 'intruder');
    await expect(client.request({ type: 'list' })).rejects.toThrow(/Wrong bridge token/);
  });

  it('reports that Eves is away when no host is running', async () => {
    const client = new BridgeClient(bridgeFolder(), 'agent');
    await expect(client.request({ type: 'list' })).rejects.toBeInstanceOf(BridgeUnavailable);
  });

  it('says another profile serves the bridge instead of taking its socket', async () => {
    const dir = bridgeFolder();
    const first = fakeEves(() => ({ type: 'tools', tools: [] }));
    void startHost(dir, first);
    await until(() => first.events.length > 0);
    const second = fakeEves(() => ({ type: 'tools', tools: [] }));
    void startHost(dir, second);
    await until(() => second.events.length > 0);
    expect(second.events[0]).toMatchObject({ type: 'busy' });
  });
});

describe('MCP server', () => {
  async function connectClient(dir: string) {
    const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
    const served = runMcp({
      dir,
      version: '9.9.9',
      transport: serverSide,
      pollMs: { away: 50, present: 50 },
    });
    const client = new Client({ name: 'test', version: '1.0.0' });
    await client.connect(clientSide);
    stops.push(async () => {
      await client.close();
      await served;
    });
    return client;
  }

  it('lists the tools Eves offers and returns text and images', async () => {
    const dir = bridgeFolder();
    const eves = fakeEves((request) =>
      request.type === 'list'
        ? { type: 'tools', tools: TOOLS }
        : request.name === 'screenshot'
          ? { type: 'result', text: 'Screenshot of the tab.', image: 'data:image/jpeg;base64,AAAA' }
          : { type: 'result', text: 'Declined by the user.', isError: true },
    );
    void startHost(dir, eves);
    await until(() => eves.events.length > 0);

    const client = await connectClient(dir);
    const { tools } = await client.listTools();
    expect(tools.map((t) => t.name)).toEqual(['read_page', 'screenshot']);
    expect(tools[0]?.inputSchema).toMatchObject({ properties: { filter: { type: 'string' } } });

    expect(await client.callTool({ name: 'screenshot', arguments: {} })).toMatchObject({
      content: [
        { type: 'text', text: 'Screenshot of the tab.' },
        { type: 'image', mimeType: 'image/jpeg', data: 'AAAA' },
      ],
    });
    expect(await client.callTool({ name: 'read_page', arguments: {} })).toMatchObject({
      content: [{ type: 'text', text: 'Declined by the user.' }],
      isError: true,
    });
  });

  it('lists no tools while Eves is away, then picks them up', async () => {
    const dir = bridgeFolder();
    const client = await connectClient(dir);
    expect((await client.listTools()).tools).toEqual([]);

    const eves = fakeEves(() => ({ type: 'tools', tools: TOOLS }));
    void startHost(dir, eves);
    let names: string[] = [];
    for (let i = 0; i < 100 && names.length === 0; i++) {
      await new Promise((r) => setTimeout(r, 30));
      names = (await client.listTools()).tools.map((t) => t.name);
    }
    expect(names).toEqual(['read_page', 'screenshot']);
  });
});

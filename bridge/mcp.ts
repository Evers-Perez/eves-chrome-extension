// The MCP server that agents start (stdio). It offers Eves's browser tools as
// Eves lists them, and runs each call through Eves, so the user's site
// permissions and confirmations apply. The list follows Eves: empty while the
// browser is closed or the bridge is off, filled (with a list-changed
// notification) once Eves answers.
import {
  fromJsonSchema,
  McpServer,
  type CallToolResult,
  type RegisteredTool,
} from '@modelcontextprotocol/server';
import { StdioServerTransport } from '@modelcontextprotocol/server/stdio';
import type { BridgeToolInfo } from '../src/bridge/protocol.ts';
import { BridgeClient, BridgeUnavailable } from './client.ts';

const INSTRUCTIONS = `Eves drives the user's Chrome. Tools act in a tab group named "Eves bridge".
Start with tabs_context or read_page; act on elements by the refs that read_page and find return.
Sites the user has not allowed ask them before each action, and risky actions (buying, deleting,
sending, passwords, uploads) are always confirmed; a call can wait for that answer. If a call says
the user declined, do not retry it. If no tools are listed, Eves is not running: ask the user to
open Chrome and turn on the bridge in Eves's settings.`;

export interface McpOptions {
  dir: string;
  version: string;
  /** Defaults to stdio. */
  transport?: Parameters<McpServer['connect']>[0];
  /** How often to look for Eves while it is away, and to refresh the list. */
  pollMs?: { away: number; present: number };
}

const failure = (text: string): CallToolResult => ({
  content: [{ type: 'text', text }],
  isError: true,
});

export async function runMcp(options: McpOptions): Promise<void> {
  const poll = options.pollMs ?? { away: 5_000, present: 60_000 };
  const bridge = new BridgeClient(options.dir, 'mcp');
  const server = new McpServer(
    { name: 'eves', version: options.version },
    { capabilities: { tools: { listChanged: true } }, instructions: INSTRUCTIONS },
  );

  async function call(name: string, args: Record<string, unknown>): Promise<CallToolResult> {
    try {
      const response = await bridge.request({ type: 'call', name, args });
      if (response.type === 'error') return failure(response.message);
      if (response.type !== 'result') return failure('Unexpected answer from Eves.');
      const image = response.image ? /^data:([^;]+);base64,(.*)$/s.exec(response.image) : null;
      return {
        content: [
          { type: 'text', text: response.text },
          ...(image?.[1] && image[2]
            ? [{ type: 'image' as const, mimeType: image[1], data: image[2] }]
            : []),
        ],
        ...(response.isError ? { isError: true } : {}),
      };
    } catch (err) {
      return failure(err instanceof Error ? err.message : String(err));
    }
  }

  // Registered tools, with the definition each was registered from.
  const registered = new Map<string, { tool: RegisteredTool; definition: string }>();

  /** Makes the registered tools match Eves's list. Returns whether Eves answered. */
  async function sync(): Promise<boolean> {
    let tools: BridgeToolInfo[];
    try {
      const response = await bridge.request({ type: 'list' });
      if (response.type !== 'tools') return false;
      tools = response.tools;
    } catch (err) {
      if (!(err instanceof BridgeUnavailable)) return false;
      tools = [];
    }
    const wanted = new Map(tools.map((t) => [t.name, t]));
    for (const [name, entry] of registered) {
      const next = wanted.get(name);
      if (!next || JSON.stringify(next) !== entry.definition) {
        entry.tool.remove();
        registered.delete(name);
      }
    }
    for (const tool of tools) {
      if (registered.has(tool.name)) continue;
      const handle = server.registerTool(
        tool.name,
        {
          description: tool.description,
          inputSchema: fromJsonSchema<Record<string, unknown>>({
            ...tool.inputSchema,
            type: 'object',
          }),
        },
        (args) => call(tool.name, args),
      );
      registered.set(tool.name, { tool: handle, definition: JSON.stringify(tool) });
    }
    return tools.length > 0;
  }

  let timer: ReturnType<typeof setTimeout> | undefined;
  const schedule = (present: boolean) => {
    timer = setTimeout(
      () => {
        void sync().then(schedule);
      },
      present ? poll.present : poll.away,
    );
    timer.unref();
  };

  schedule(await sync());
  await server.connect(options.transport ?? new StdioServerTransport());
  await new Promise<void>((resolve) => {
    server.server.onclose = () => {
      resolve();
    };
  });
  clearTimeout(timer);
  bridge.close();
}

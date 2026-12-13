// Messages of the MCP bridge. Shared by the extension (src/bridge/) and the
// Node programs (bridge/), so it imports nothing.
//
//   MCP client ⇄ `eves-bridge mcp` ⇄ socket ⇄ `eves-bridge host` ⇄ native messaging ⇄ Eves
//
// The MCP server and the native host talk newline-delimited JSON over a Unix
// socket (a named pipe on Windows) that only the user can open, and each
// connection starts with a hello carrying the token from the bridge folder.
// The host and the extension use Chrome's native messaging framing.

/** The native messaging host's registered name. */
export const HOST_NAME = 'com.eves.bridge';

export interface BridgeToolInfo {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
}

/** From an MCP server to Eves (through the host). */
export type BridgeRequest =
  | { id: string; type: 'list' }
  | { id: string; type: 'call'; name: string; args: Record<string, unknown> };

/** From Eves to an MCP server (through the host). */
export type BridgeResponse =
  | { id: string; type: 'tools'; tools: BridgeToolInfo[] }
  | { id: string; type: 'result'; text: string; image?: string; isError?: boolean }
  | { id: string; type: 'error'; message: string };

/** Socket handshake. */
export interface BridgeHello {
  type: 'hello';
  token: string;
  client: string;
}
export type BridgeHelloReply = { type: 'welcome' } | { type: 'refused'; message: string };

/** From the host to Eves, besides requests. */
export type HostEvent =
  | { type: 'ready'; version: string }
  | { type: 'busy'; message: string }
  | { type: 'clients'; names: string[] };

export function isBridgeRequest(value: unknown): value is BridgeRequest {
  if (typeof value !== 'object' || value === null) return false;
  const v = value as Record<string, unknown>;
  if (typeof v.id !== 'string') return false;
  if (v.type === 'list') return true;
  return (
    v.type === 'call' &&
    typeof v.name === 'string' &&
    typeof v.args === 'object' &&
    v.args !== null &&
    !Array.isArray(v.args)
  );
}

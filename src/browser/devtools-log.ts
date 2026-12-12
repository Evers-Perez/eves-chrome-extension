// Console messages and network requests of the agent's tabs, collected over
// the DevTools Protocol once a tool first asks for them. Kept in memory per
// tab, newest last, and dropped when the debugger leaves the tab.
import { cdp, onCdpEvent, onDetached } from './debugger.ts';

export interface ConsoleEntry {
  level: string;
  text: string;
  url?: string;
  line?: number;
  time: number;
}

export interface NetworkEntry {
  id: string;
  method: string;
  url: string;
  type?: string;
  status?: number;
  mimeType?: string;
  failed?: string;
  time: number;
}

const MAX_ENTRIES = 500;

interface TabLog {
  console: ConsoleEntry[];
  network: Map<string, NetworkEntry>;
}

const logs = new Map<number, TabLog>();
let wired = false;

function push<T>(list: T[], item: T): void {
  list.push(item);
  if (list.length > MAX_ENTRIES) list.splice(0, list.length - MAX_ENTRIES);
}

interface RemoteObject {
  type: string;
  value?: unknown;
  description?: string;
  unserializableValue?: string;
}

function formatArg(arg: RemoteObject): string {
  if (arg.value !== undefined) {
    return typeof arg.value === 'string' ? arg.value : JSON.stringify(arg.value);
  }
  return arg.unserializableValue ?? arg.description ?? arg.type;
}

/** Handles one protocol event; exported for tests. */
export function recordEvent(tabId: number, method: string, params: unknown): void {
  const log = logs.get(tabId);
  if (!log) return;
  const p = params as Record<string, unknown>;
  switch (method) {
    case 'Runtime.consoleAPICalled': {
      const args = (p.args as RemoteObject[] | undefined) ?? [];
      const stack = p.stackTrace as
        { callFrames?: { url: string; lineNumber: number }[] } | undefined;
      const frame = stack?.callFrames?.[0];
      push(log.console, {
        level: p.type === 'warning' ? 'warn' : String(p.type),
        text: args.map(formatArg).join(' '),
        ...(frame?.url ? { url: frame.url, line: frame.lineNumber + 1 } : {}),
        time: Date.now(),
      });
      break;
    }
    case 'Runtime.exceptionThrown': {
      const details = p.exceptionDetails as {
        text: string;
        url?: string;
        lineNumber?: number;
        exception?: RemoteObject;
      };
      push(log.console, {
        level: 'error',
        text: details.exception?.description ?? details.text,
        ...(details.url ? { url: details.url, line: (details.lineNumber ?? 0) + 1 } : {}),
        time: Date.now(),
      });
      break;
    }
    case 'Log.entryAdded': {
      const entry = p.entry as { level: string; text: string; url?: string; lineNumber?: number };
      push(log.console, {
        level: entry.level === 'warning' ? 'warn' : entry.level,
        text: entry.text,
        ...(entry.url ? { url: entry.url, line: (entry.lineNumber ?? 0) + 1 } : {}),
        time: Date.now(),
      });
      break;
    }
    case 'Network.requestWillBeSent': {
      const request = p.request as { method: string; url: string };
      const id = String(p.requestId);
      log.network.set(id, {
        id,
        method: request.method,
        url: request.url,
        ...(typeof p.type === 'string' ? { type: p.type } : {}),
        time: Date.now(),
      });
      if (log.network.size > MAX_ENTRIES) {
        const oldest = log.network.keys().next().value;
        if (oldest !== undefined) log.network.delete(oldest);
      }
      break;
    }
    case 'Network.responseReceived': {
      const entry = log.network.get(String(p.requestId));
      const response = p.response as { status: number; mimeType: string };
      if (entry) {
        entry.status = response.status;
        entry.mimeType = response.mimeType;
      }
      break;
    }
    case 'Network.loadingFailed': {
      const entry = log.network.get(String(p.requestId));
      if (entry) entry.failed = String(p.errorText);
      break;
    }
  }
}

/**
 * Starts collecting for a tab. Returns true if collection was already on,
 * false if it started now (so earlier activity is missing).
 */
export async function startCapture(tabId: number): Promise<boolean> {
  if (!wired) {
    wired = true;
    onCdpEvent(recordEvent);
    onDetached((id) => logs.delete(id));
  }
  if (logs.has(tabId)) return true;
  logs.set(tabId, { console: [], network: new Map() });
  // Runtime.enable also replays console messages logged before now.
  await cdp(tabId, 'Runtime.enable');
  await cdp(tabId, 'Log.enable');
  await cdp(tabId, 'Network.enable');
  return false;
}

export function consoleEntries(tabId: number): ConsoleEntry[] {
  return logs.get(tabId)?.console ?? [];
}

export function networkEntries(tabId: number): NetworkEntry[] {
  return [...(logs.get(tabId)?.network.values() ?? [])];
}

export function clearLog(tabId: number, which: 'console' | 'network'): void {
  const log = logs.get(tabId);
  if (!log) return;
  if (which === 'console') log.console = [];
  else log.network.clear();
}

/** Test hook: start a log without the debugger. */
export function _startLogForTest(tabId: number): void {
  logs.set(tabId, { console: [], network: new Map() });
}

import { clearLog, consoleEntries, networkEntries, startCapture } from '../browser/devtools-log.ts';
import { authorizeCurrentTab } from './authorize.ts';
import { plural } from './plural.ts';
import { defineTool, ToolError } from './types.ts';

const NOT_STARTED =
  'Collection started now, so earlier activity is missing. Reload the page (navigate to its URL) or repeat the action, then call this again.';

function filterRegex(pattern: unknown): RegExp | null {
  if (typeof pattern !== 'string' || !pattern.trim()) return null;
  try {
    return new RegExp(pattern, 'i');
  } catch {
    throw new ToolError(`"${pattern}" is not a valid regular expression.`);
  }
}

function limitOf(value: unknown): number {
  return typeof value === 'number' && value > 0 ? Math.min(Math.floor(value), 200) : 50;
}

export const readConsole = defineTool<{
  pattern?: string;
  errors_only?: boolean;
  limit?: number;
  clear?: boolean;
}>({
  name: 'read_console_messages',
  description:
    'Read console messages and uncaught errors from the current tab, newest last. Use pattern (a regex) to filter, errors_only for errors and warnings, clear to empty the list after reading.',
  parameters: {
    type: 'object',
    properties: {
      pattern: { type: 'string' },
      errors_only: { type: 'boolean' },
      limit: { type: 'number', description: 'Most messages to return (default 50).' },
      clear: { type: 'boolean' },
    },
  },
  readOnly: true,
  async run(args, ctx) {
    await authorizeCurrentTab(ctx, 'read', 'read_console_messages', 'Read the console');
    const tabId = ctx.tabs.currentTabId;
    const wasOn = await startCapture(tabId);
    const regex = filterRegex(args.pattern);
    const entries = consoleEntries(tabId).filter(
      (e) =>
        (!args.errors_only || e.level === 'error' || e.level === 'warn') &&
        (!regex || regex.test(e.text)),
    );
    const shown = entries.slice(-limitOf(args.limit));
    if (args.clear) clearLog(tabId, 'console');
    const lines = shown.map(
      (e) =>
        `[${e.level}] ${e.text.slice(0, 500)}${e.url ? ` (${e.url}:${String(e.line ?? 0)})` : ''}`,
    );
    const header = `${String(entries.length)} message(s)${entries.length > shown.length ? `, showing the last ${String(shown.length)}` : ''}.`;
    return {
      text: [header, ...lines, ...(wasOn || lines.length ? [] : [NOT_STARTED])].join('\n'),
      summary: plural(entries.length, 'message', 'messages'),
    };
  },
});

export const readNetwork = defineTool<{
  pattern?: string;
  failed_only?: boolean;
  limit?: number;
  clear?: boolean;
}>({
  name: 'read_network_requests',
  description:
    'List network requests made by the current tab (method, URL, status, type), newest last. Use pattern (a regex on the URL) to filter and failed_only for errors.',
  parameters: {
    type: 'object',
    properties: {
      pattern: { type: 'string' },
      failed_only: { type: 'boolean' },
      limit: { type: 'number', description: 'Most requests to return (default 50).' },
      clear: { type: 'boolean' },
    },
  },
  readOnly: true,
  async run(args, ctx) {
    await authorizeCurrentTab(ctx, 'read', 'read_network_requests', 'Read network requests');
    const tabId = ctx.tabs.currentTabId;
    const wasOn = await startCapture(tabId);
    const regex = filterRegex(args.pattern);
    const entries = networkEntries(tabId).filter(
      (e) =>
        (!args.failed_only || e.failed !== undefined || (e.status ?? 0) >= 400) &&
        (!regex || regex.test(e.url)),
    );
    const shown = entries.slice(-limitOf(args.limit));
    if (args.clear) clearLog(tabId, 'network');
    const lines = shown.map((e) => {
      const outcome = e.failed ?? (e.status !== undefined ? String(e.status) : 'pending');
      return `${e.method} ${e.url.slice(0, 300)} → ${outcome}${e.type ? ` ${e.type}` : ''}`;
    });
    const header = `${String(entries.length)} request(s)${entries.length > shown.length ? `, showing the last ${String(shown.length)}` : ''}.`;
    return {
      text: [header, ...lines, ...(wasOn || lines.length ? [] : [NOT_STARTED])].join('\n'),
      summary: plural(entries.length, 'request', 'requests'),
    };
  },
});

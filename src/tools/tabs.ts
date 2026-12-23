import { normalizeUrl } from './navigate.ts';
import { plural } from './plural.ts';
import { defineTool, numberArg, stringArg } from './types.ts';

export const tabsContext = defineTool<Record<string, never>>({
  name: 'tabs_context',
  description: "List the agent's tabs (its tab group) and which one is current.",
  parameters: { type: 'object', properties: {} },
  readOnly: true,
  async run(_args, ctx) {
    const tabs = await ctx.tabs.list();
    const lines = tabs.map(
      (t) => `${t.current ? '* ' : '  '}tab ${String(t.id)}: ${t.title || '(untitled)'} — ${t.url}`,
    );
    return {
      text: `Agent tabs (* = current):\n${lines.join('\n')}`,
      summary: plural(tabs.length, 'tab', 'tabs'),
    };
  },
});

export const tabsCreate = defineTool<{ url?: string }>({
  name: 'tabs_create',
  description: "Open a new tab in the agent's group, optionally at a URL, and make it current.",
  parameters: {
    type: 'object',
    properties: { url: { type: 'string', description: 'Optional URL to open.' } },
  },
  readOnly: false,
  async run(args, ctx) {
    const raw = stringArg(args, 'url', false);
    const base = (await ctx.tabs.list()).find((t) => t.current)?.url;
    const url = raw ? normalizeUrl(raw, base) : undefined;
    if (url) {
      await ctx.authorize({
        kind: 'navigate',
        tool: 'tabs_create',
        url,
        description: `Open ${url}`,
      });
    }
    const id = await ctx.tabs.create(url);
    return {
      text: `Opened tab ${String(id)}${url ? ` at ${url}` : ''}. It is now the current tab.`,
    };
  },
});

export const switchTab = defineTool<{ tabId: number }>({
  name: 'switch_tab',
  description: "Make another of the agent's tabs current. Get ids from tabs_context.",
  parameters: {
    type: 'object',
    properties: { tabId: { type: 'number' } },
    required: ['tabId'],
  },
  readOnly: true,
  async run(args, ctx) {
    const id = numberArg(args, 'tabId');
    const tab = (await ctx.tabs.list()).find((t) => t.id === id);
    await ctx.tabs.switchTo(id);
    return {
      text: `Tab ${String(id)} is now current.`,
      ...(tab ? { summary: tab.title || tab.url } : {}),
    };
  },
});

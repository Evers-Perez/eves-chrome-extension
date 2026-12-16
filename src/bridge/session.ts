// Runs browser tools for MCP clients connected through the bridge. Calls
// share one tab group ("Eves bridge") and go through the same permission
// gate as the side panel's agent; since nobody may be watching the panel,
// approvals are asked with notifications and denied after 10 minutes. The
// bridge never shares a tab with a task from the panel.
import { browser } from 'wxt/browser';
import { askUser } from '../browser/agent-runner.ts';
import { TabGroupAgentTabs } from '../browser/agent-tabs.ts';
import { detach, resetCanceled } from '../browser/debugger.ts';
import { hideIndicators, showIndicator } from '../browser/indicator.ts';
import { getTargetTab } from '../browser/page-text.ts';
import { BRIDGE_OWNER, claimTab, releaseTabs } from '../browser/tab-claims.ts';
import { PermissionGate } from '../permissions/gate.ts';
import type { PermissionSettings } from '../permissions/policy.ts';
import { loadSettings, updateSettings, type Settings } from '../storage/settings.ts';
import { toolsFor } from '../tools/index.ts';
import { ToolError, type Tool, type ToolContext } from '../tools/types.ts';
import type { BridgeToolInfo } from './protocol.ts';

/** Tools that only make sense inside Eves's own agent loop. */
const NOT_BRIDGED = new Set(['propose_plan', 'gif_recording']);

/** Let go of the tabs (and Chrome's debugging bar) after this long without calls. */
const IDLE_MS = 60_000;

export const BRIDGE_GROUP_TITLE = 'Eves bridge';

export interface BridgeCallResult {
  text: string;
  image?: string;
  isError?: boolean;
}

export class BridgeSession {
  private readonly id = `bridge-${crypto.randomUUID()}`;
  private tabs: TabGroupAgentTabs | undefined;
  private controller = new AbortController();
  private gate: PermissionGate | undefined;
  private permissions: PermissionSettings | undefined;
  private idle: ReturnType<typeof setTimeout> | undefined;

  private tools(settings: Settings): Tool<never>[] {
    // MCP clients can usually read images, so screenshots are always offered.
    return toolsFor({ vision: true, javascript: settings.agent.allowJavaScript }).filter(
      (tool) => !NOT_BRIDGED.has(tool.name),
    );
  }

  async list(): Promise<BridgeToolInfo[]> {
    const settings = await loadSettings();
    return this.tools(settings).map((tool) => ({
      name: tool.name,
      description: tool.description,
      inputSchema: tool.parameters,
    }));
  }

  private async ensureTabs(): Promise<TabGroupAgentTabs> {
    if (this.tabs) {
      const alive = await browser.tabs.get(this.tabs.currentTabId).catch(() => undefined);
      if (alive) {
        // Released while idle; a task from the panel may have taken it since.
        claimTab(BRIDGE_OWNER, this.tabs.currentTabId);
        return this.tabs;
      }
    }
    const target = (await getTargetTab()) ?? (await browser.tabs.create({ active: true }));
    if (target.id === undefined) throw new ToolError('No tab to work in.');
    // Throws if a task from the panel is working in the user's tab.
    this.tabs = await TabGroupAgentTabs.start(target.id, {
      title: BRIDGE_GROUP_TITLE,
      owner: BRIDGE_OWNER,
    });
    resetCanceled([target.id]);
    return this.tabs;
  }

  private ensureGate(): PermissionGate {
    this.gate ??= new PermissionGate({
      settings: () => {
        if (!this.permissions) throw new Error('Permissions not loaded.');
        return this.permissions;
      },
      ask: (request) =>
        askUser(this.id, request, () => undefined, this.controller.signal, {
          conversationId: '',
          unattended: true,
        }),
      allowSite: async (site) => {
        const latest = await loadSettings();
        const next = await updateSettings({
          permissions: { sites: { ...latest.permissions.sites, [site]: 'allow' } },
        });
        this.permissions = next.permissions;
      },
      newId: () => crypto.randomUUID(),
    });
    return this.gate;
  }

  async call(name: string, args: Record<string, unknown>): Promise<BridgeCallResult> {
    clearTimeout(this.idle);
    try {
      const settings = await loadSettings();
      this.permissions = settings.permissions;
      const tools = this.tools(settings);
      const tool = tools.find((t) => t.name === name);
      if (!tool) return { text: `There is no tool named ${name}.`, isError: true };
      if (this.controller.signal.aborted) this.controller = new AbortController();
      const tabs = await this.ensureTabs();
      const gate = this.ensureGate();
      const run = async (t: Tool<never>, a: Record<string, unknown>, ctx: ToolContext) => {
        await showIndicator(ctx.tabs.currentTabId, { owner: BRIDGE_OWNER });
        return t.run(a as never, ctx);
      };
      const ctx: ToolContext = {
        tabs,
        signal: this.controller.signal,
        vision: true,
        authorize: (request) => gate.authorize(request),
        runTool: (toolName, toolArgs, c) => {
          const inner = tools.find((t) => t.name === toolName);
          if (!inner) throw new ToolError(`There is no tool named ${toolName}.`);
          return run(inner, toolArgs, c);
        },
      };
      const result = await run(tool, args, ctx);
      return { text: result.text, ...(result.image ? { image: result.image } : {}) };
    } catch (err) {
      return { text: err instanceof Error ? err.message : String(err), isError: true };
    } finally {
      this.idle = setTimeout(() => {
        void this.release();
      }, IDLE_MS);
    }
  }

  /** Stops calls in progress (the page's Stop button, or the bridge turning off). */
  stop(): void {
    this.controller.abort();
    void this.release();
  }

  private async release(): Promise<void> {
    clearTimeout(this.idle);
    await this.tabs?.release();
    const released = releaseTabs(BRIDGE_OWNER);
    await Promise.all([detach(released), hideIndicators(released)]);
  }
}

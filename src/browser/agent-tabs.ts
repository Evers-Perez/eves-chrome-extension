// The agent works in a tab group named "Eves": the tab the user started in,
// plus any tabs the agent opens. Tools act only on tabs in the group, so the
// rest of the user's tabs stay out of reach.
import { browser } from 'wxt/browser';
import { ToolError, type AgentTabs } from '../tools/types.ts';

export const GROUP_TITLE = 'Eves';

const LOAD_TIMEOUT_MS = 30_000;

/** Resolves when the tab finishes loading (or after a timeout). */
export function waitForLoad(tabId: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    const done = () => {
      clearTimeout(timer);
      browser.tabs.onUpdated.removeListener(onUpdated);
      signal?.removeEventListener('abort', done);
      resolve();
    };
    const onUpdated = (id: number, info: { status?: string }) => {
      if (id === tabId && info.status === 'complete') done();
    };
    const timer = setTimeout(done, LOAD_TIMEOUT_MS);
    browser.tabs.onUpdated.addListener(onUpdated);
    signal?.addEventListener('abort', done);
    // It may already be loaded.
    void browser.tabs.get(tabId).then(
      (tab) => {
        if (tab.status === 'complete') done();
      },
      () => {
        done();
      },
    );
  });
}

export interface AgentTabsOptions {
  /** Work without bringing tabs to the front, for runs nobody is watching. */
  background?: boolean;
  /** The tab group's title (default "Eves"). */
  title?: string;
  /** Called with each tab the run opens. */
  onTab?: (tabId: number) => void | Promise<void>;
}

export class TabGroupAgentTabs implements AgentTabs {
  private current: number;
  private groupId: number | undefined;

  private constructor(
    tabId: number,
    private readonly options: AgentTabsOptions,
  ) {
    this.current = tabId;
  }

  /** Puts the starting tab into a new group for this run. */
  static async start(tabId: number, options: AgentTabsOptions = {}): Promise<TabGroupAgentTabs> {
    const tabs = new TabGroupAgentTabs(tabId, options);
    await tabs.addToGroup(tabId);
    return tabs;
  }

  get currentTabId(): number {
    return this.current;
  }

  get group(): number | undefined {
    return this.groupId;
  }

  private async addToGroup(tabId: number): Promise<void> {
    try {
      const existing = this.groupId;
      const groupId = await browser.tabs.group(
        existing !== undefined ? { groupId: existing, tabIds: [tabId] } : { tabIds: [tabId] },
      );
      if (existing === undefined) {
        await browser.tabGroups.update(groupId, {
          title: this.options.title ?? GROUP_TITLE,
          color: 'green',
          // Background runs stay out of the way until the user looks.
          collapsed: this.options.background === true,
        });
      }
      this.groupId = groupId;
    } catch {
      // Grouping is a convenience; some windows (popups, app windows) refuse it.
    }
  }

  private async tabIds(): Promise<number[]> {
    if (this.groupId === undefined) return [this.current];
    const tabs = await browser.tabs.query({ groupId: this.groupId });
    const ids = tabs.map((t) => t.id).filter((id): id is number => id !== undefined);
    return ids.includes(this.current) ? ids : [this.current, ...ids];
  }

  async list() {
    const ids = await this.tabIds();
    const tabs = await Promise.all(ids.map((id) => browser.tabs.get(id).catch(() => undefined)));
    return tabs
      .filter((t) => t?.id !== undefined)
      .map((t) => ({
        id: t?.id ?? -1,
        title: t?.title ?? '',
        url: t?.url ?? '',
        current: t?.id === this.current,
      }));
  }

  async create(url?: string): Promise<number> {
    const current = await browser.tabs.get(this.current).catch(() => undefined);
    const tab = await browser.tabs.create({
      ...(url ? { url } : {}),
      active: !this.options.background,
      ...(current ? { windowId: current.windowId, index: current.index + 1 } : {}),
    });
    if (tab.id === undefined) throw new ToolError('Could not open a tab.');
    await this.addToGroup(tab.id);
    await this.options.onTab?.(tab.id);
    this.current = tab.id;
    if (url) await waitForLoad(tab.id);
    return tab.id;
  }

  async switchTo(tabId: number): Promise<void> {
    const ids = await this.tabIds();
    if (!ids.includes(tabId)) {
      throw new ToolError(
        `Tab ${String(tabId)} is not one of the agent's tabs. Use tabs_context to list them.`,
      );
    }
    if (!this.options.background) await browser.tabs.update(tabId, { active: true });
    this.current = tabId;
  }
}

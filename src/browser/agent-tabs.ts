// The agent works in one tab group per chat, named after the chat's first
// request until the model gives it a title: the tab the user started in, plus
// any tabs the agent opens. Follow-up messages work in the same group while
// Chrome still has it. Tools act only on tabs in the group, so the rest of the
// user's tabs stay out of reach.
//
// The run brings its tabs to the front only while the user is on one of
// them. Once the user has moved to another tab, new tabs open in the
// background and switching tabs doesn't take the user's focus. While the run
// lasts, Chrome may not discard its tabs (Memory Saver), since a hidden tab
// is exactly where the work happens.
import { browser } from 'wxt/browser';
import {
  loadChatGroup,
  loadChatGroups,
  renameChatGroup,
  saveChatGroup,
  type ChatGroup,
} from '../storage/chat-groups.ts';
import { ToolError, type AgentTabs } from '../tools/types.ts';
import { groupTitle, userTabId, type GroupColor, type RunStatus } from './attention.ts';
import { claimTab } from './tab-claims.ts';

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

/**
 * Whether a run may bring its tabs to the front: never for background runs,
 * otherwise only while the user is on one of its tabs.
 */
export function mayActivate(
  background: boolean,
  userTab: number | undefined,
  runTabs: readonly number[],
): boolean {
  return !background && userTab !== undefined && runTabs.includes(userTab);
}

/**
 * The chat's group, if a run starting in `tab` can work there, and whether
 * the tab has to move into it. Null means a new group: the chat has none,
 * Chrome no longer has it (`live` is what Chrome says about it now), or it is
 * in another window, where joining it would take the tab along.
 */
export function groupToJoin(
  saved: ChatGroup | null,
  live: { windowId: number } | undefined,
  tab: { windowId: number; groupId: number },
): { groupId: number; moveTab: boolean } | null {
  if (!saved || live?.windowId !== tab.windowId) return null;
  return { groupId: saved.groupId, moveTab: tab.groupId !== saved.groupId };
}

/**
 * The colours a new group for a chat stays away from: those of the other
 * chats' groups that are still open. `open` is every group Chrome has now, so
 * a colour the person gave a group counts, and a group no chat has doesn't.
 */
export function openChatColors(
  chats: Readonly<Record<string, ChatGroup>>,
  open: readonly { id: number; color: GroupColor }[],
  conversationId?: string,
): GroupColor[] {
  const others = new Set(
    Object.entries(chats)
      .filter(([id]) => id !== conversationId)
      .map(([, group]) => group.groupId),
  );
  return open.filter((group) => others.has(group.id)).map((group) => group.color);
}

/** `openChatColors` for the browser as it is now. */
export async function currentChatColors(conversationId?: string): Promise<GroupColor[]> {
  try {
    const [chats, open] = await Promise.all([loadChatGroups(), browser.tabGroups.query({})]);
    return openChatColors(chats, open, conversationId);
  } catch {
    // Two groups of one colour are no reason to refuse a task.
    return [];
  }
}

export interface AgentTabsOptions {
  /** Work without bringing tabs to the front, for runs nobody is watching. */
  background?: boolean;
  /** The chat the run belongs to, whose tab group it joins. Without it, the run gets a new group. */
  conversationId?: string;
  /** The title of a chat's first tab group (default "Eves"). */
  title?: string;
  /** The title is fixed: the chat never gets another. */
  titled?: boolean;
  /** The colour of a new tab group (default green). */
  color?: GroupColor;
  /** The run the tabs belong to; a tab another run holds is refused. */
  owner?: string;
  /** Called with each tab the run opens. */
  onTab?: (tabId: number) => void | Promise<void>;
}

export class TabGroupAgentTabs implements AgentTabs {
  private current: number;
  private groupId: number | undefined;
  private groupName: string;
  private groupColor: GroupColor;
  private status: RunStatus = 'working';
  /** Each tab's autoDiscardable before the run, to put back when it ends. */
  private readonly discardable = new Map<number, boolean>();

  private constructor(
    tabId: number,
    private readonly options: AgentTabsOptions,
  ) {
    this.current = tabId;
    this.groupName = options.title ?? GROUP_TITLE;
    this.groupColor = options.color ?? 'green';
  }

  /** Puts the starting tab into its chat's group, or into a new one. */
  static async start(tabId: number, options: AgentTabsOptions = {}): Promise<TabGroupAgentTabs> {
    const tabs = new TabGroupAgentTabs(tabId, options);
    tabs.claim(tabId);
    await tabs.enterGroup();
    for (const id of await tabs.tabIds()) await tabs.keep(id);
    return tabs;
  }

  private async enterGroup(): Promise<void> {
    const { conversationId } = this.options;
    const saved = conversationId ? await loadChatGroup(conversationId) : null;
    if (saved) {
      // The chat keeps its name, also when its group has to be made again.
      this.groupName = saved.title;
      const [live, tab] = await Promise.all([
        browser.tabGroups.get(saved.groupId).catch(() => undefined),
        browser.tabs.get(this.current).catch(() => undefined),
      ]);
      const join = tab && groupToJoin(saved, live, tab);
      if (live && join) {
        this.groupId = join.groupId;
        this.groupColor = live.color;
        // The title still says how the last run went.
        await this.setStatus('working');
        if (join.moveTab) await this.addToGroup(this.current);
      }
    }
    if (this.groupId === undefined) await this.addToGroup(this.current);
    if (conversationId && this.groupId !== undefined) {
      await saveChatGroup(conversationId, {
        groupId: this.groupId,
        title: this.groupName,
        titled: saved?.titled ?? this.options.titled ?? false,
        color: this.groupColor,
      });
    }
  }

  /** Takes a tab for the run; throws if another run is working in it. */
  private claim(tabId: number): void {
    if (this.options.owner) claimTab(this.options.owner, tabId);
  }

  /** Keeps Chrome from discarding a tab while the run uses it. */
  private async keep(tabId: number): Promise<void> {
    if (this.discardable.has(tabId)) return;
    const tab = await browser.tabs.get(tabId).catch(() => undefined);
    if (!tab) return;
    this.discardable.set(tabId, tab.autoDiscardable);
    await browser.tabs.update(tabId, { autoDiscardable: false }).catch(() => undefined);
  }

  /** The run is over: its tabs may be discarded again. */
  async release(): Promise<void> {
    const entries = [...this.discardable];
    this.discardable.clear();
    await Promise.all(
      entries.map(([id, value]) =>
        browser.tabs.update(id, { autoDiscardable: value }).catch(() => undefined),
      ),
    );
  }

  /** Whether the run may bring a tab to the front now. */
  private async mayActivate(): Promise<boolean> {
    if (this.options.background) return false;
    return mayActivate(false, await userTabId(), await this.tabIds());
  }

  get currentTabId(): number {
    return this.current;
  }

  get group(): number | undefined {
    return this.groupId;
  }

  /** The group's title, without the run's state. */
  get title(): string {
    return this.groupName;
  }

  get color(): GroupColor {
    return this.groupColor;
  }

  private async addToGroup(tabId: number): Promise<void> {
    try {
      const existing = this.groupId;
      const groupId = await browser.tabs.group(
        existing !== undefined ? { groupId: existing, tabIds: [tabId] } : { tabIds: [tabId] },
      );
      if (existing === undefined) {
        await browser.tabGroups.update(groupId, {
          title: this.groupName,
          color: this.groupColor,
          // Background runs stay out of the way until the user looks.
          collapsed: this.options.background === true,
        });
      }
      this.groupId = groupId;
    } catch {
      // Grouping is a convenience; some windows (popups, app windows) refuse it.
    }
  }

  /** Shows the run's state in its group's title. */
  async setStatus(status: RunStatus): Promise<void> {
    this.status = status;
    await this.showTitle();
  }

  /** Gives the group, and the chat's later tasks, another title. The run's state stays. */
  async setTitle(title: string): Promise<void> {
    this.groupName = title;
    await this.showTitle();
    const { conversationId } = this.options;
    if (conversationId) await renameChatGroup(conversationId, title);
  }

  private async showTitle(): Promise<void> {
    if (this.groupId === undefined) return;
    await browser.tabGroups
      .update(this.groupId, { title: groupTitle(this.groupName, this.status) })
      .catch(() => undefined);
  }

  /** The run's tabs: its group, and the tab it works in. */
  async tabIds(): Promise<number[]> {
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
      active: await this.mayActivate(),
      ...(current ? { windowId: current.windowId, index: current.index + 1 } : {}),
    });
    if (tab.id === undefined) throw new ToolError('Could not open a tab.');
    this.claim(tab.id);
    await this.addToGroup(tab.id);
    await this.keep(tab.id);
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
        "That tab isn't part of this task.",
      );
    }
    this.claim(tabId);
    if (await this.mayActivate()) await browser.tabs.update(tabId, { active: true });
    await this.keep(tabId);
    this.current = tabId;
  }
}

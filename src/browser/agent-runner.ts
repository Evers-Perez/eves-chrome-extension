// Runs agent tasks in the background service worker.
//
// Unlike plain chat, an agent run does not belong to the panel that started
// it: closing the panel leaves it running, and reopening the panel picks it
// up again through a snapshot. The reply's state is saved to session storage
// after every step.
import { browser, type Browser } from 'wxt/browser';
import { storage } from 'wxt/utils/storage';
import { applyToTurn, startAssistantTurn, type AssistantTurn } from '../agent/conversation.ts';
import type { ChatTitleRequest } from '../agent/chat-title.ts';
import { runAgent } from '../agent/loop.ts';
import { resolveModes } from '../agent/modes.ts';
import { ReplyError, replyErrorEvent } from '../agent/reply-errors.ts';
import { loadSkillTool, skillsPrompt, withoutInvokedSkill } from '../agent/skills.ts';
import { stepTitle } from '../agent/step-titles.ts';
import { listSkills, pickableSkills } from '../storage/skills.ts';
import { pinnedFilesPrompt, readSavedFileTool } from '../agent/saved-files.ts';
import { fileBudgetChars } from '../files/attachments.ts';
import { listFiles, pinnedFiles } from '../storage/files.ts';
import type { BackgroundEvent } from '../agent/protocol.ts';
import { formatSize, type UploadableFile } from '../files/attachments.ts';
import { getOllamaCapabilities } from '../providers/ollama.ts';
import type { ChatMessage } from '../providers/types.ts';
import {
  PermissionGate,
  type ApprovalAnswer,
  type ApprovalDecision,
  type ApprovalRequest,
} from '../permissions/gate.ts';
import { policyFor, type PermissionSettings } from '../permissions/policy.ts';
import {
  isConfigured,
  loadSettings,
  updateSettings,
  watchSettings,
  type Settings,
} from '../storage/settings.ts';
import { loadChatTitle, loadConversation, updateTurnInHistory } from '../storage/history.ts';
import { claimTitleCall } from '../storage/chat-groups.ts';
import { claimTabs, loadSession, saveSession } from '../storage/tab-sessions.ts';
import { toolsFor } from '../tools/index.ts';
import { ToolError, type Tool, type ToolContext } from '../tools/types.ts';
import { currentChatColors, TabGroupAgentTabs, waitForLoad } from './agent-tabs.ts';
import { detach, resetCanceled } from './debugger.ts';
import { hideIndicators, showIndicator } from './indicator.ts';
import { clearApprovalNotice, notifyApproval, notifyFinished } from '../workflows/notify.ts';
import {
  isWatched,
  pickGroupColor,
  setWaiting,
  taskGroupTitle,
  type GroupColor,
  type RunStatus,
} from './attention.ts';
import { ownerOf, releaseTabs, TabBusyError, tabsOpenTo } from './tab-claims.ts';
import { addRunningTask, removeRunningTask, updateRunningTask } from '../storage/running.ts';
import { comingTitle, nameChat } from './chat-naming.ts';
import { holdWorker } from './keep-alive.ts';
import { GifRecorder } from './recorder.ts';
import { getTargetTab } from './page-text.ts';
import { ensureServerOriginRule } from './server-origin.ts';
import { enablePanelOn } from './side-panel.ts';

const MAX_STORED_RUNS = 20;

const runStore = storage.defineItem<Record<string, AssistantTurn>>('session:agentRuns', {
  fallback: {},
});

interface ActiveRun {
  controller: AbortController;
  turn: AssistantTurn;
}

const active = new Map<string, ActiveRun>();

/** Runs past the limit check, with their group colours. */
const admitted = new Map<string, GroupColor>();

/** The text of the last user message, without attached pages, files or skills. */
export function taskText(messages: ChatMessage[]): string {
  const last = messages.findLast((m) => m.role === 'user');
  if (!last) return '';
  const text =
    typeof last.content === 'string'
      ? last.content
      : last.content.map((p) => (p.type === 'text' ? p.text : '')).join(' ');
  return withoutInvokedSkill(text)
    .replace(/<([a-z_-]+)\b[^>]*>[\s\S]*?<\/\1>/gi, ' ')
    .trim();
}

/** The request for a title of the chat these messages belong to. */
export function titleRequest(
  messages: ChatMessage[],
  settings: Settings,
  signal: AbortSignal,
): ChatTitleRequest {
  return {
    server: settings.server,
    model: settings.server.model,
    firstMessage: taskText(messages.filter((m) => m.role === 'user').slice(0, 1)),
    signal,
  };
}

/** Approval prompts waiting for the user, keyed by run and approval id. */
const pendingApprovals = new Map<string, (answer: ApprovalAnswer) => void>();

/** Called when the panel answers an approval prompt. */
export function resolveApproval(runId: string, approvalId: string, decision: ApprovalDecision) {
  pendingApprovals.get(`${runId}:${approvalId}`)?.(decision);
}

/** Unanswered approvals in runs nobody is watching are denied after this. */
export const UNATTENDED_APPROVAL_MS = 10 * 60_000;

/** Where else to ask, beyond panels showing the conversation. */
export interface AskOptions {
  conversationId: string;
  /** Nobody is watching: always notify, and deny after UNATTENDED_APPROVAL_MS. */
  unattended?: boolean;
  /** Whether the user is watching the run. If not, notify, and keep waiting. */
  watched?: () => Promise<boolean>;
  /** The run's tab, shown when the notification is clicked. */
  tabId?: number;
  /** Called when the run starts and stops waiting for the user. */
  onWaiting?: (waiting: boolean) => void;
}

/**
 * Asks the user to approve an action: in the panel through `emit`, with a
 * notification when the run is unattended or the user isn't watching it, and
 * on the toolbar badge. Unattended requests are denied after a while; the
 * rest wait for an answer.
 */
export function askUser(
  runId: string,
  request: ApprovalRequest,
  emit: (event: BackgroundEvent) => void,
  signal: AbortSignal,
  options?: AskOptions,
): Promise<ApprovalAnswer> {
  const key = `${runId}:${request.approvalId}`;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let notified = false;
  const notify = () => {
    if (!options) return;
    notified = true;
    void notifyApproval(runId, options.conversationId, request, options.tabId);
  };
  void setWaiting(runId, true);
  options?.onWaiting?.(true);
  return new Promise<ApprovalAnswer>((resolve, reject) => {
    const onAbort = () => {
      reject(new ToolError('Stopped by the user.', 'You stopped this task.'));
    };
    pendingApprovals.set(key, (decision) => {
      signal.removeEventListener('abort', onAbort);
      resolve(decision);
    });
    signal.addEventListener('abort', onAbort, { once: true });
    emit({ type: 'agent.approval', id: runId, approval: request });
    if (options?.unattended) {
      // Nobody may be looking at a panel: ask with a notification too, and
      // give up after a while.
      notify();
      timer = setTimeout(() => {
        pendingApprovals.get(key)?.('unanswered');
      }, UNATTENDED_APPROVAL_MS);
    } else if (options?.watched) {
      // The user may be on another tab: tell them, and wait as long as it takes.
      void options.watched().then((watched) => {
        if (!watched && pendingApprovals.has(key)) notify();
      });
    }
  }).finally(() => {
    clearTimeout(timer);
    pendingApprovals.delete(key);
    void setWaiting(runId, false);
    options?.onWaiting?.(false);
    emit({ type: 'agent.approval_done', id: runId, approvalId: request.approvalId });
    if (options && notified) {
      void clearApprovalNotice(runId, request.approvalId, options.conversationId, options.tabId);
    }
  });
}

async function persist(turn: AssistantTurn): Promise<void> {
  const stored = await runStore.getValue();
  // Keep the newest runs; insertion order is chronological.
  const entries = Object.entries(stored).filter(([id]) => id !== turn.id);
  const kept = entries.slice(Math.max(0, entries.length - (MAX_STORED_RUNS - 1)));
  await runStore.setValue({ ...Object.fromEntries(kept), [turn.id]: turn });
}

export interface AgentRunOptions {
  /** Saved conversation to update with the final reply. */
  conversationId?: string;
  /** Open this page in a new tab and work there. */
  startUrl?: string;
  /** The tab the conversation belongs to, where the run starts. Without it, the tab the user is on. */
  tabId?: number;
  /** The panel session the run belongs to; tabs the run opens join it. */
  sessionKey?: string;
  /** Open the tab in the background, for runs nobody is watching. */
  background?: boolean;
  /** Nobody is watching: ask for approvals with notifications, with a time limit. */
  unattended?: boolean;
  /** Title for the chat's tab group, instead of one made from the request. */
  groupTitle?: string;
  /** Files the user attached, which upload_file can put on a page. */
  files?: UploadableFile[];
  /** Skills the user chose in the conversation, whose files load_skill can read. */
  invokedSkills?: string[];
}

export async function startAgentRun(
  id: string,
  messages: ChatMessage[],
  broadcast: (event: BackgroundEvent) => void,
  options: AgentRunOptions = {},
): Promise<AssistantTurn> {
  const controller = new AbortController();
  const run: ActiveRun = { controller, turn: { ...startAssistantTurn(id), steps: [] } };
  active.set(id, run);
  const emit = (event: BackgroundEvent) => {
    run.turn = applyToTurn(run.turn, event);
    broadcast(event);
  };

  const recorder = new GifRecorder();
  let unwatchSettings: (() => void) | undefined;
  let tabs: TabGroupAgentTabs | undefined;
  let watched: (() => Promise<boolean>) | undefined;
  let notifyTab: number | undefined;
  // No panel needs to be open for the run to go on.
  const releaseWorker = holdWorker();
  try {
    const settings = await loadSettings();
    if (!isConfigured(settings)) {
      emit({
        type: 'chat.error',
        id,
        kind: 'not_configured',
        message: 'Choose a server and a model in the settings first.',
      });
      return run.turn;
    }
    const chatColors = await currentChatColors(options.conversationId);
    // From here until the task is admitted nothing may wait: of two tasks
    // started at once, the second has to see the first.
    //
    // Each task makes its own model calls; a local server may serve one at a time.
    // (An empty or zero field in the settings still allows one.)
    const n = Math.max(1, Math.floor(settings.agent.maxRuns) || 1);
    if (admitted.size >= n) {
      throw new ReplyError(
        n === 1
          ? 'Eves is already running 1 task, the most at once. Stop it, wait for it to finish, or change Tasks at once in the settings.'
          : `Eves is already running ${String(n)} tasks, the most at once. Stop one, wait for one to finish, or change Tasks at once in the settings.`,
      );
    }
    const color = pickGroupColor([...admitted.values(), ...chatColors]);
    admitted.set(id, color);
    await ensureServerOriginRule(settings.server.baseUrl);
    const target = options.startUrl
      ? await openStartPage(options.startUrl, settings.permissions, options.background ?? false)
      : options.background
        ? await browser.tabs.create({ active: false })
        : options.tabId !== undefined
          ? await sessionTab(options.tabId)
          : ((await getTargetTab()) ?? (await browser.tabs.create({ active: true })));
    if (target.id === undefined) {
      throw new ReplyError("Eves couldn't find a tab to work in. Try again.");
    }
    notifyTab = options.tabId ?? target.id;
    // The tabs the run works in belong to its conversation: opening the panel
    // on one shows it. A scheduled run's first tab starts a session of its own.
    const session =
      options.sessionKey ??
      (options.conversationId && options.background ? String(target.id) : undefined);
    if (session && !options.sessionKey && options.conversationId) {
      await seedSession(session, options.conversationId);
    }
    const joinSession = async (tabId: number) => {
      if (!session) return;
      await claimTabs(session, [tabId]);
      // New tabs get a panel too, so Chrome can keep it open when the run
      // switches to them. The panel's own tab already has one; setting it
      // again could reload it.
      if (tabId !== options.tabId) await enablePanelOn(tabId);
    };
    // Looked up first: a title that comes while the group is set up isn't missed.
    const titleCall = options.conversationId ? comingTitle(options.conversationId) : undefined;
    // The chat may have its title from Chat mode, or from before a restart.
    const known = options.conversationId ? await loadChatTitle(options.conversationId) : null;
    // A tab another task is working in is refused here.
    const runTabs = await TabGroupAgentTabs.start(target.id, {
      ...(options.background ? { background: true } : {}),
      ...(options.conversationId ? { conversationId: options.conversationId } : {}),
      title: options.groupTitle ?? known?.title ?? taskGroupTitle(taskText(messages)),
      titled: options.groupTitle !== undefined || known !== null,
      color,
      owner: id,
      onTab: joinSession,
    });
    tabs = runTabs;
    // A group the chat already had keeps its own colour.
    admitted.set(id, runTabs.color);
    await joinSession(target.id);
    await addRunningTask({
      id,
      title: runTabs.title,
      tabId: target.id,
      status: 'working',
      ...(session ? { sessionKey: session } : {}),
      ...(options.conversationId ? { conversationId: options.conversationId } : {}),
      startedAt: Date.now(),
    });
    const rename = async (title: string | null) => {
      if (title) await Promise.all([runTabs.setTitle(title), updateRunningTask(id, { title })]);
    };
    void titleCall?.then(rename);
    watched = async () => isWatched(await runTabs.tabIds());
    const ask: AskOptions | undefined = options.conversationId
      ? {
          conversationId: options.conversationId,
          tabId: notifyTab,
          onWaiting: (waiting) => {
            void runTabs.setStatus(waiting ? 'needs-you' : 'working');
            void updateRunningTask(id, { status: waiting ? 'needs-you' : 'working' });
          },
          ...(options.unattended ? { unattended: true } : { watched }),
        }
      : undefined;
    // A new task: a Cancel on the debugging bar from an earlier one no longer
    // applies in the tabs this one can reach, its starting tab and the rest of
    // its group. A tab another run holds keeps its Cancel, and so does one
    // outside the group. A Cancel from here on holds until this task ends.
    resetCanceled(tabsOpenTo(id, await runTabs.tabIds(), ownerOf));
    const caps = await getOllamaCapabilities(settings.server, settings.server.model).catch(
      () => null,
    );
    const { vision, toolMode } = resolveModes(settings.agent, caps);

    let permissions = settings.permissions;
    const gate = new PermissionGate({
      settings: () => permissions,
      ask: (request) => askUser(id, request, emit, controller.signal, ask),
      allowSite: async (site) => {
        const latest = await loadSettings();
        const next = await updateSettings({
          permissions: { sites: { ...latest.permissions.sites, [site]: 'allow' } },
        });
        permissions = next.permissions;
      },
      newId: () => crypto.randomUUID(),
    });
    // Permission changes made during the run, such as switching between Ask
    // and Auto in the panel, apply from the next action. Whether a plan is
    // required stays as it was, since the tools offered depend on it.
    const { requirePlan } = permissions;
    unwatchSettings = watchSettings((latest) => {
      permissions = { ...latest.permissions, requirePlan };
    });

    // Skills: the model sees names and descriptions, and loads one with a tool.
    const skills = (await listSkills()).filter((s) => s.enabled);
    const pickable = pickableSkills(skills);
    const pinned = pinnedFiles(await listFiles());
    const offerSkills =
      pickable.length > 0 ||
      skills.some((s) => options.invokedSkills?.includes(s.name) && s.files.length > 0);

    // Each step shows the on-page indicator on the tab it works in and, while
    // recording, adds a frame to the GIF.
    const tools = [
      ...toolsFor({
        vision,
        plan: permissions.requirePlan,
        javascript: settings.agent.allowJavaScript,
      }),
      ...(offerSkills ? [loadSkillTool(skills)] : []),
      ...(pinned.length
        ? [
            readSavedFileTool(pinned, {
              vision,
              budgetChars: fileBudgetChars(settings.agent.contextBudget),
            }),
          ]
        : []),
    ].map((tool): Tool<never> => ({
      ...tool,
      run: async (args, ctx) => {
        await showIndicator(ctx.tabs.currentTabId, {
          owner: id,
          auto: permissions.defaultPolicy === 'allow',
        });
        void updateRunningTask(id, { tabId: ctx.tabs.currentTabId });
        const result = await tool.run(args, ctx);
        if (recorder.recording && tool.name !== 'gif_recording') {
          const title = stepTitle(tool.name, args);
          const caption = result.summary ? `${title} ${result.summary}` : title;
          await recorder.capture(ctx.tabs.currentTabId, caption);
        }
        return result;
      },
    }));
    const runTool = (name: string, args: Record<string, unknown>, ctx: ToolContext) => {
      const tool = tools.find((t) => t.name === name);
      if (!tool) throw new ToolError(`There is no tool named ${name}.`);
      return tool.run(args as never, ctx);
    };

    await runAgent(
      {
        id,
        messages,
        startingPoint: `Starting tab ${String(target.id)}: ${target.title ?? ''} — ${target.url ?? 'new tab'}`,
        ...(pickable.length ? { skills: skillsPrompt(pickable) } : {}),
        ...(pinned.length ? { pinnedFiles: pinnedFilesPrompt(pinned) } : {}),
        ...(options.files?.length
          ? {
              attachedFiles: options.files.map(
                (f) => `${f.name} (${f.mimeType}, ${formatSize(f.size)})`,
              ),
            }
          : {}),
      },
      {
        server: settings.server,
        model: settings.server.model,
        settings: settings.agent,
        tools,
        requirePlan: permissions.requirePlan,
        toolContext: {
          tabs,
          signal: controller.signal,
          vision,
          authorize: (request) => gate.authorize(request),
          recorder,
          runTool,
          ...(options.files?.length ? { attachments: options.files } : {}),
          proposePlan: async (plan) => {
            const decision = await askUser(
              id,
              {
                approvalId: crypto.randomUUID(),
                tool: 'propose_plan',
                site: plan.sites.join(', '),
                url: '',
                description: plan.steps.map((s, i) => `${String(i + 1)}. ${s}`).join('\n'),
                plan: { ...plan, confirmRisky: permissions.confirmRisky },
              },
              emit,
              controller.signal,
              ask,
            );
            if (decision === 'deny' || decision === 'unanswered') {
              throw new ToolError(
                'The user rejected the plan. Ask them what to change before trying again.',
                decision === 'deny' ? 'You denied this plan.' : undefined,
              );
            }
            gate.approvePlan(plan.sites);
          },
        },
        toolMode,
        signal: controller.signal,
        emit,
        onFirstReply: () => {
          const { conversationId } = options;
          if (!conversationId) return;
          const request = titleRequest(messages, settings, controller.signal);
          void nameChat(conversationId, request, () => claimTitleCall(conversationId)).then(rename);
        },
        onStep: () => persist(run.turn),
      },
    );
  } catch (err) {
    // The person reads this tool error too: it says why the task can't start.
    emit(replyErrorEvent(id, err instanceof TabBusyError ? new ReplyError(err.message) : err));
  } finally {
    unwatchSettings?.();
    releaseWorker();
    // Save a recording the model forgot to stop.
    if (recorder.recording) await recorder.stop().catch(() => undefined);
    if (run.turn.status === 'streaming') {
      emit(replyErrorEvent(id, new ReplyError('The task ended unexpectedly.')));
    }
    await persist(run.turn);
    if (options.conversationId) {
      await updateTurnInHistory(options.conversationId, run.turn).catch(() => undefined);
    }
    await tabs?.setStatus(statusOf(run.turn));
    await tabs?.release();
    // A run the user started and then left: say how it went. (Unattended
    // runs report through the scheduler.)
    if (
      options.conversationId &&
      !options.unattended &&
      run.turn.status !== 'stopped' &&
      watched &&
      !(await watched().catch(() => true))
    ) {
      await notifyFinished(
        options.conversationId,
        run.turn.status === 'done' ? 'Eves finished the task' : "Eves couldn't finish the task",
        run.turn.status === 'done' ? run.turn.content : (run.turn.error ?? ''),
        notifyTab,
      );
    }
    active.delete(id);
    admitted.delete(id);
    await removeRunningTask(id);
    // Release this run's tabs (and Chrome's debugging bar on them).
    const released = releaseTabs(id);
    await Promise.all([detach(released), hideIndicators(released)]);
  }
  return run.turn;
}

function statusOf(turn: AssistantTurn): RunStatus {
  if (turn.status === 'done') return 'done';
  if (turn.status === 'stopped') return 'stopped';
  return 'failed';
}

/** The tab a panel's conversation belongs to. */
async function sessionTab(tabId: number): Promise<Browser.tabs.Tab> {
  try {
    return await browser.tabs.get(tabId);
  } catch {
    throw new ReplyError('The tab this chat belongs to was closed.');
  }
}

/** Gives a scheduled run's tab a session showing its conversation. */
async function seedSession(key: string, conversationId: string): Promise<void> {
  if (await loadSession(key)) return;
  const turns = (await loadConversation(conversationId)) ?? [];
  await saveSession(key, { conversationId, turns, writer: 'background' });
}

async function openStartPage(
  url: string,
  permissions: PermissionSettings,
  background: boolean,
): Promise<Browser.tabs.Tab> {
  const decision = policyFor(url, permissions);
  if (decision.policy === 'block') {
    throw new ReplyError(
      `Eves can't start on ${decision.site}. ${decision.reason ?? 'The site is blocked.'}`,
    );
  }
  const tab = await browser.tabs.create({ url, active: !background });
  if (tab.id !== undefined) await waitForLoad(tab.id);
  return tab;
}

export function stopAgentRun(id: string): boolean {
  const run = active.get(id);
  run?.controller.abort();
  return !!run;
}

/** The latest state of a run, for a panel that reconnects. */
export async function agentRunSnapshot(id: string): Promise<AssistantTurn | undefined> {
  const live = active.get(id);
  if (live) return live.turn;
  const stored = (await runStore.getValue())[id];
  if (stored?.status === 'streaming') {
    // Saved mid-run, then the service worker restarted.
    return {
      ...stored,
      status: 'error',
      error: 'The task was interrupted when the extension restarted. Ask again to continue.',
    };
  }
  return stored;
}

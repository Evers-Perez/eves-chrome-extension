// Runs scheduled shortcuts. Each scheduled shortcut has one chrome.alarms
// alarm at its next run time; when it fires, the shortcut runs unattended in
// a background tab, the result is saved to the history, and a notification
// says how it went. Alarms survive browser restarts, and ones missed while
// the browser was closed fire when it starts.
import { browser, type Browser } from 'wxt/browser';
import { storage } from 'wxt/utils/storage';
import { runChat } from '../agent/chat.ts';
import {
  applyToTurn,
  startAssistantTurn,
  toModelMessages,
  type AssistantTurn,
  type UserTurn,
} from '../agent/conversation.ts';
import type { BackgroundEvent } from '../agent/protocol.ts';
import { startAgentRun } from '../browser/agent-runner.ts';
import { ensureServerOriginRule } from '../browser/server-origin.ts';
import { saveConversation, updateTurnInHistory } from '../storage/history.ts';
import { loadSettings } from '../storage/settings.ts';
import { getShortcut, listShortcuts, type Shortcut } from '../storage/shortcuts.ts';
import { notifyFinished } from './notify.ts';
import { scheduleStateItem, RUN_SHORTCUT, type ScheduleState } from './schedule-state.ts';
import { nextRunAfter } from './schedule.ts';

const ALARM_PREFIX = 'shortcut:';

async function setState(id: string, patch: ScheduleState): Promise<void> {
  const all = await scheduleStateItem.getValue();
  await scheduleStateItem.setValue({ ...all, [id]: { ...all[id], ...patch } });
}

/** Makes the alarms match the scheduled shortcuts. */
export async function syncAlarms(now = Date.now()): Promise<void> {
  const [shortcuts, state, alarms] = await Promise.all([
    listShortcuts(),
    scheduleStateItem.getValue(),
    browser.alarms.getAll(),
  ]);
  const wanted = new Map<string, number>();
  for (const s of shortcuts) {
    if (!s.schedule) continue;
    const next = nextRunAfter(s.schedule, now, state[s.id]?.lastRunAt);
    if (next !== null) wanted.set(`${ALARM_PREFIX}${s.id}`, next);
  }
  for (const alarm of alarms) {
    if (!alarm.name.startsWith(ALARM_PREFIX)) continue;
    const when = wanted.get(alarm.name);
    if (when === undefined) {
      await browser.alarms.clear(alarm.name);
    } else if (Math.abs(alarm.scheduledTime - when) < 1000) {
      wanted.delete(alarm.name);
    }
  }
  for (const [name, when] of wanted) await browser.alarms.create(name, { when });
}

const running = new Set<string>();

async function runChatShortcut(id: string, messages: UserTurn[]): Promise<AssistantTurn> {
  let turn = startAssistantTurn(id);
  const settings = await loadSettings();
  await ensureServerOriginRule(settings.server.baseUrl);
  await runChat({
    id,
    messages: toModelMessages(messages),
    settings,
    signal: new AbortController().signal,
    emit: (event) => {
      turn = applyToTurn(turn, event);
    },
  });
  return turn;
}

/** Runs a shortcut unattended now. Returns the saved conversation's id. */
export async function runShortcut(
  shortcut: Shortcut,
  broadcast: (event: BackgroundEvent) => void,
): Promise<string | null> {
  if (running.has(shortcut.id)) return null;
  running.add(shortcut.id);
  const conversationId = crypto.randomUUID();
  try {
    const user: UserTurn = {
      id: crypto.randomUUID(),
      role: 'user',
      text: shortcut.prompt,
      shortcut: shortcut.name,
    };
    const browse = shortcut.mode === 'browse';
    const placeholder = {
      ...startAssistantTurn(crypto.randomUUID()),
      ...(browse ? { steps: [] } : {}),
    };
    await saveConversation(conversationId, [user, placeholder], { source: 'schedule' });
    await setState(shortcut.id, {
      lastRunAt: Date.now(),
      lastConversationId: conversationId,
      running: true,
    });
    // Set the next alarm now, in case the worker stops during the run.
    await syncAlarms();

    let turn: AssistantTurn;
    if (browse) {
      turn = await startAgentRun(placeholder.id, toModelMessages([user]), broadcast, {
        conversationId,
        ...(shortcut.startUrl ? { startUrl: shortcut.startUrl } : {}),
        background: true,
        unattended: true,
        groupTitle: `Eves /${shortcut.name}`,
      });
    } else {
      turn = await runChatShortcut(placeholder.id, [user]);
      await updateTurnInHistory(conversationId, turn);
    }
    await setState(shortcut.id, { lastStatus: turn.status, running: false });
    const outcome =
      turn.status === 'done'
        ? turn.content
        : (turn.error ?? (turn.status === 'stopped' ? 'Stopped.' : "Didn't finish."));
    await notifyFinished(
      conversationId,
      `/${shortcut.name} ${turn.status === 'done' ? 'finished' : "didn't finish"}`,
      outcome,
    );
    return conversationId;
  } catch (err) {
    await setState(shortcut.id, { lastStatus: 'error', running: false });
    // The run reports its own errors in the turn; what gets here is a bare exception.
    const detail = err instanceof Error ? err.message : String(err);
    await notifyFinished(
      conversationId,
      `/${shortcut.name} didn't finish`,
      `Eves couldn't run the shortcut.${detail ? ` (${detail})` : ''}`,
    );
    return conversationId;
  } finally {
    running.delete(shortcut.id);
  }
}

export function startScheduler(broadcast: (event: BackgroundEvent) => void): void {
  browser.alarms.onAlarm.addListener((alarm: Browser.alarms.Alarm) => {
    if (!alarm.name.startsWith(ALARM_PREFIX)) return;
    void getShortcut(alarm.name.slice(ALARM_PREFIX.length)).then((shortcut) => {
      if (shortcut?.schedule) void runShortcut(shortcut, broadcast);
      else void syncAlarms();
    });
  });

  // "Run now" from the settings page.
  browser.runtime.onMessage.addListener((message: unknown, sender) => {
    const m = message as { type?: unknown; id?: unknown } | null;
    if (m?.type !== RUN_SHORTCUT || typeof m.id !== 'string') return;
    if (sender.id !== browser.runtime.id || !sender.url?.startsWith(browser.runtime.getURL('/'))) {
      return;
    }
    void getShortcut(m.id).then((shortcut) => {
      if (shortcut) void runShortcut(shortcut, broadcast);
    });
  });

  // A worker that stopped mid-run leaves "running" set; clear it.
  void scheduleStateItem
    .getValue()
    .then((all) =>
      scheduleStateItem.setValue(
        Object.fromEntries(Object.entries(all).map(([id, s]) => [id, { ...s, running: false }])),
      ),
    );
  void syncAlarms();
  storage.watch('local:shortcuts', () => {
    void syncAlarms();
  });
}

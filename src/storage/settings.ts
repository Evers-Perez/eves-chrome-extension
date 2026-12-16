// User settings, kept in chrome.storage.local.
//
// Stored values are merged over the defaults on every read, so adding a new
// setting never breaks an existing install.
import { storage } from 'wxt/utils/storage';
import {
  DEFAULT_PERMISSIONS,
  type PermissionSettings,
  type SitePolicy,
} from '../permissions/policy.ts';

export type ReasoningEffort = 'default' | 'none' | 'low' | 'medium' | 'high';

export const REASONING_EFFORTS: readonly ReasoningEffort[] = [
  'default',
  'none',
  'low',
  'medium',
  'high',
];

export type PanelMode = 'chat' | 'browse';
/** How tools are offered: the API's tool calling, or described in the prompt. */
export type ToolMode = 'auto' | 'native' | 'text';
/** Whether the model is sent screenshots. */
export type VisionMode = 'auto' | 'on' | 'off';
/** Colour scheme of Eves's pages; "system" follows the operating system. */
export type Theme = 'system' | 'light' | 'dark';

export const THEMES: readonly Theme[] = ['system', 'light', 'dark'];

export interface ServerSettings {
  /** Base URL of an OpenAI-compatible server, with or without a trailing /v1. */
  baseUrl: string;
  /** Sent as `Authorization: Bearer <key>` when set. */
  apiKey: string;
  /** Model id from the server's /v1/models list. */
  model: string;
}

export interface Settings {
  server: ServerSettings;
  /** Reasoning effort for chat replies; "default" leaves it to the server. */
  chatReasoningEffort: ReasoningEffort;
  /**
   * Upper bound on tokens per reply. Servers keep generating after a client
   * disconnects, so this cap is what actually bounds a runaway answer.
   */
  maxTokens: number;
  /** Show the model's thinking while it streams. */
  showThinking: boolean;
  /** Characters of page text attached by "ask about this page". */
  pageTextBudget: number;
  /** Chat answers questions; browse runs the agent with browser tools. */
  mode: PanelMode;
  agent: AgentSettings;
  permissions: PermissionSettings;
  /** Let MCP clients use the browser tools through the native bridge. Off by default. */
  bridgeEnabled: boolean;
  appearance: AppearanceSettings;
}

export interface AppearanceSettings {
  theme: Theme;
}

export interface AgentSettings {
  /** Agent steps are many short calls, so they default to low effort. */
  reasoningEffort: ReasoningEffort;
  maxSteps: number;
  /** Token cap for each model call within a run. */
  stepMaxTokens: number;
  /** Tokens of conversation and tool results kept per call. */
  contextBudget: number;
  toolMode: ToolMode;
  vision: VisionMode;
  /** Offer the javascript tool, which runs code in pages. Off by default. */
  allowJavaScript: boolean;
  /**
   * Browse tasks that may run at once. Each one makes its own model calls, and
   * a local server may answer only one at a time.
   */
  maxRuns: number;
}

export const DEFAULT_SETTINGS: Settings = {
  server: {
    baseUrl: 'http://localhost:11434',
    apiKey: '',
    model: '',
  },
  chatReasoningEffort: 'default',
  maxTokens: 4096,
  showThinking: true,
  pageTextBudget: 24_000,
  mode: 'chat',
  agent: {
    reasoningEffort: 'low',
    maxSteps: 20,
    stepMaxTokens: 2048,
    contextBudget: 48_000,
    toolMode: 'auto',
    vision: 'auto',
    allowJavaScript: false,
    maxRuns: 3,
  },
  permissions: DEFAULT_PERMISSIONS,
  bridgeEnabled: false,
  appearance: {
    theme: 'system',
  },
};

/** Stored form: any subset of the settings, possibly from an older version. */
export type SettingsPatch = Partial<
  Omit<Settings, 'server' | 'agent' | 'permissions' | 'appearance'>
> & {
  server?: Partial<ServerSettings>;
  agent?: Partial<AgentSettings>;
  permissions?: Partial<PermissionSettings>;
  appearance?: Partial<AppearanceSettings>;
};
type StoredSettings = SettingsPatch;

const settingsItem = storage.defineItem<StoredSettings>('local:settings', { fallback: {} });

export function mergeSettings(stored: StoredSettings | null | undefined): Settings {
  const s = stored ?? {};
  return {
    ...DEFAULT_SETTINGS,
    ...s,
    server: { ...DEFAULT_SETTINGS.server, ...s.server },
    agent: { ...DEFAULT_SETTINGS.agent, ...s.agent },
    permissions: {
      ...DEFAULT_SETTINGS.permissions,
      ...s.permissions,
      sites: { ...s.permissions?.sites },
    },
    appearance: { ...DEFAULT_SETTINGS.appearance, ...s.appearance },
  };
}

export async function loadSettings(): Promise<Settings> {
  return mergeSettings(await settingsItem.getValue());
}

export async function saveSettings(next: Settings): Promise<void> {
  await settingsItem.setValue(next);
}

export async function updateSettings(patch: SettingsPatch): Promise<Settings> {
  const current = await loadSettings();
  const next = mergeSettings({
    ...current,
    ...patch,
    server: { ...current.server, ...patch.server },
    agent: { ...current.agent, ...patch.agent },
    permissions: { ...current.permissions, ...patch.permissions },
    appearance: { ...current.appearance, ...patch.appearance },
  });
  await saveSettings(next);
  return next;
}

/**
 * Applies a form's edits (the difference between what it loaded, `base`, and
 * what it holds now, `edited`) to the latest stored settings, so changes made
 * elsewhere while the form was open (an "always allow" from the panel, the
 * bridge switch) survive its Save.
 */
export function applyEdits(latest: Settings, base: Settings, edited: Settings): Settings {
  const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
  function merge<T extends object>(l: T, b: T, e: T): T {
    const out = { ...l };
    for (const key of Object.keys(e) as (keyof T)[]) {
      if (!same(e[key], b[key])) out[key] = e[key];
    }
    return out;
  }
  // Sites the form added, changed or removed win; the rest come from the latest.
  const siteKeys = new Set([
    ...Object.keys(latest.permissions.sites),
    ...Object.keys(base.permissions.sites),
    ...Object.keys(edited.permissions.sites),
  ]);
  const sites = Object.fromEntries(
    [...siteKeys]
      .map((site) => {
        const was = base.permissions.sites[site];
        const now = edited.permissions.sites[site];
        return [site, was === now ? latest.permissions.sites[site] : now] as const;
      })
      .filter((entry): entry is readonly [string, SitePolicy] => entry[1] !== undefined),
  );
  return {
    ...merge(latest, base, edited),
    server: merge(latest.server, base.server, edited.server),
    agent: merge(latest.agent, base.agent, edited.agent),
    permissions: {
      ...merge(latest.permissions, base.permissions, edited.permissions),
      sites,
    },
    appearance: merge(latest.appearance, base.appearance, edited.appearance),
  };
}

export function watchSettings(callback: (settings: Settings) => void): () => void {
  return settingsItem.watch((value) => {
    callback(mergeSettings(value));
  });
}

/** True once a server URL and a model have been chosen. */
export function isConfigured(settings: Settings): boolean {
  return settings.server.baseUrl.trim() !== '' && settings.server.model.trim() !== '';
}

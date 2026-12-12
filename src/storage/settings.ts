// User settings, kept in chrome.storage.local.
//
// Stored values are merged over the defaults on every read, so adding a new
// setting never breaks an existing install.
import { storage } from 'wxt/utils/storage';

export type ReasoningEffort = 'default' | 'none' | 'low' | 'medium' | 'high';

export const REASONING_EFFORTS: readonly ReasoningEffort[] = [
  'default',
  'none',
  'low',
  'medium',
  'high',
];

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
};

/** Stored form: any subset of the settings, possibly from an older version. */
type StoredSettings = Partial<Omit<Settings, 'server'>> & { server?: Partial<ServerSettings> };

const settingsItem = storage.defineItem<StoredSettings>('local:settings', { fallback: {} });

export function mergeSettings(stored: StoredSettings | null | undefined): Settings {
  const s = stored ?? {};
  return {
    ...DEFAULT_SETTINGS,
    ...s,
    server: { ...DEFAULT_SETTINGS.server, ...s.server },
  };
}

export async function loadSettings(): Promise<Settings> {
  return mergeSettings(await settingsItem.getValue());
}

export async function saveSettings(next: Settings): Promise<void> {
  await settingsItem.setValue(next);
}

export async function updateSettings(
  patch: Partial<Omit<Settings, 'server'>> & { server?: Partial<ServerSettings> },
): Promise<Settings> {
  const current = await loadSettings();
  const next = mergeSettings({
    ...current,
    ...patch,
    server: { ...current.server, ...patch.server },
  });
  await saveSettings(next);
  return next;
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

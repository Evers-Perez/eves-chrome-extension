// Saved prompts the user runs by name ("/standup"), from the panel or on a
// schedule.
import { storage } from 'wxt/utils/storage';
import { scheduleProblem, type Schedule } from '../workflows/schedule.ts';
import type { PanelMode } from './settings.ts';

export interface Shortcut {
  id: string;
  /** Lower-case letters, digits and dashes; typed as "/name". */
  name: string;
  prompt: string;
  mode: PanelMode;
  /** For browse shortcuts: open this page in a new tab and start there. */
  startUrl?: string;
  /** Runs the shortcut on its own, in the background. */
  schedule?: Schedule;
  createdAt: number;
}

const shortcutsItem = storage.defineItem<Shortcut[]>('local:shortcuts', { fallback: [] });

export class ShortcutError extends Error {}

/** Why saving failed. A `ShortcutError` is written for the person; anything else is wrapped. */
export function saveErrorText(err: unknown): string {
  if (err instanceof ShortcutError) return err.message;
  const detail = err instanceof Error ? err.message : String(err);
  return `Eves couldn't save the shortcut. Try again. (${detail})`;
}

/** "Daily Standup!" → "daily-standup". */
export function toShortcutName(input: string): string {
  return input
    .trim()
    .toLowerCase()
    .replace(/^\//, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32);
}

export async function listShortcuts(): Promise<Shortcut[]> {
  return shortcutsItem.getValue();
}

export function watchShortcuts(callback: (list: Shortcut[]) => void): () => void {
  return shortcutsItem.watch((list) => {
    callback(list);
  });
}

export async function getShortcut(id: string): Promise<Shortcut | undefined> {
  return (await shortcutsItem.getValue()).find((s) => s.id === id);
}

/** Adds or replaces a shortcut. Throws a ShortcutError the user can act on. */
export async function saveShortcut(
  input: Omit<Shortcut, 'id' | 'createdAt' | 'name'> & {
    id?: string;
    name: string;
    createdAt?: number;
  },
): Promise<Shortcut> {
  const name = toShortcutName(input.name);
  if (!name) throw new ShortcutError('Give the shortcut a name, like "standup".');
  const prompt = input.prompt.trim();
  if (!prompt) throw new ShortcutError('The shortcut needs a prompt.');
  let startUrl: string | undefined;
  if (input.mode === 'browse' && input.startUrl?.trim()) {
    try {
      const url = new URL(input.startUrl.trim());
      if (url.protocol !== 'http:' && url.protocol !== 'https:') throw new Error();
      startUrl = url.href;
    } catch {
      throw new ShortcutError(
        'The start page must be a full web address, like https://example.com.',
      );
    }
  }
  if (input.schedule) {
    const problem = scheduleProblem(input.schedule);
    if (problem) throw new ShortcutError(problem);
  }
  const [list, skills] = await Promise.all([
    shortcutsItem.getValue(),
    // Read directly, not through storage/skills.ts, which imports this file.
    storage.getItem<{ name: string }[]>('local:skills', { fallback: [] }),
  ]);
  if (list.some((s) => s.name === name && s.id !== input.id)) {
    throw new ShortcutError(`There is already a shortcut named /${name}.`);
  }
  if (skills.some((s) => s.name === name)) {
    throw new ShortcutError(`/${name} is already a skill. Shortcuts and skills share names.`);
  }
  const shortcut: Shortcut = {
    id: input.id ?? crypto.randomUUID(),
    name,
    prompt,
    mode: input.mode,
    ...(startUrl ? { startUrl } : {}),
    ...(input.schedule ? { schedule: input.schedule } : {}),
    createdAt: input.createdAt ?? Date.now(),
  };
  const index = list.findIndex((s) => s.id === shortcut.id);
  const next = index === -1 ? [...list, shortcut] : list.with(index, shortcut);
  await shortcutsItem.setValue(next.sort((a, b) => a.name.localeCompare(b.name)));
  return shortcut;
}

export async function deleteShortcut(id: string): Promise<void> {
  const list = await shortcutsItem.getValue();
  await shortcutsItem.setValue(list.filter((s) => s.id !== id));
}

/** Shortcuts (or skills) matching what follows "/" in the composer, best first. */
export function matchShortcuts<T extends { name: string }>(list: T[], query: string): T[] {
  const q = toShortcutName(query);
  if (!q) return list;
  const starts = list.filter((s) => s.name.startsWith(q));
  const contains = list.filter((s) => !s.name.startsWith(q) && s.name.includes(q));
  return [...starts, ...contains];
}

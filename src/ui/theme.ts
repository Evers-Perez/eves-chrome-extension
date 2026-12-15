// Applies the theme setting to an extension page, as data-theme on <html>.
//
// Settings load asynchronously, so the last choice is also kept in
// localStorage (shared by all of Eves's pages) and applied synchronously
// before the first render. Without it, a page would open in the system
// scheme and then switch.
import { THEMES, loadSettings, watchSettings, type Theme } from '../storage/settings.ts';

const CACHE_KEY = 'eves:theme';

export function applyTheme(theme: Theme, root: HTMLElement = document.documentElement): void {
  root.dataset.theme = theme;
  try {
    localStorage.setItem(CACHE_KEY, theme);
  } catch {
    // Storage can be unavailable; the setting still applies on this page.
  }
}

/** The theme last applied on any of Eves's pages, or "system". */
export function cachedTheme(): Theme {
  let value: string | null = null;
  try {
    value = localStorage.getItem(CACHE_KEY);
  } catch {
    // Fall through to the default.
  }
  return THEMES.find((theme) => theme === value) ?? 'system';
}

/**
 * Applies the cached theme now, then the stored setting and every later
 * change to it. Returns a function that stops following it.
 */
export function followTheme(root: HTMLElement = document.documentElement): () => void {
  applyTheme(cachedTheme(), root);
  // A change seen by the watcher is newer than what the first load returns.
  let changed = false;
  let stopped = false;
  void loadSettings().then((s) => {
    if (!changed && !stopped) applyTheme(s.appearance.theme, root);
  });
  const unwatch = watchSettings((s) => {
    changed = true;
    applyTheme(s.appearance.theme, root);
  });
  return () => {
    stopped = true;
    unwatch();
  };
}

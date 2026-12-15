// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import { updateSettings } from '../../../src/storage/settings.ts';
import { applyTheme, cachedTheme, followTheme } from '../../../src/ui/theme.ts';

const root = () => document.documentElement;

describe('theme', () => {
  beforeEach(() => {
    fakeBrowser.reset();
    localStorage.clear();
    delete root().dataset.theme;
  });

  it('marks the page with the theme and remembers it', () => {
    applyTheme('dark');
    expect(root().dataset.theme).toBe('dark');
    expect(cachedTheme()).toBe('dark');
  });

  it('falls back to the system scheme for a missing or unknown cached value', () => {
    expect(cachedTheme()).toBe('system');
    localStorage.setItem('eves:theme', 'purple');
    expect(cachedTheme()).toBe('system');
  });

  it('applies the cached theme at once, then the stored setting', async () => {
    await updateSettings({ appearance: { theme: 'light' } });
    localStorage.setItem('eves:theme', 'dark');
    const stop = followTheme();
    // Synchronously, before settings have loaded.
    expect(root().dataset.theme).toBe('dark');
    await vi.waitFor(() => {
      expect(root().dataset.theme).toBe('light');
    });
    expect(cachedTheme()).toBe('light');
    stop();
  });

  it('follows changes to the setting until stopped', async () => {
    const stop = followTheme();
    await vi.waitFor(() => {
      expect(root().dataset.theme).toBe('system');
    });
    await updateSettings({ appearance: { theme: 'dark' } });
    await vi.waitFor(() => {
      expect(root().dataset.theme).toBe('dark');
    });
    stop();
    await updateSettings({ appearance: { theme: 'light' } });
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(root().dataset.theme).toBe('dark');
  });
});

import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import {
  applyEdits,
  DEFAULT_SETTINGS,
  isConfigured,
  loadSettings,
  mergeSettings,
  updateSettings,
  watchSettings,
} from '../../../src/storage/settings.ts';

describe('settings', () => {
  beforeEach(() => {
    fakeBrowser.reset();
  });

  it('returns the defaults on a fresh install', async () => {
    expect(await loadSettings()).toEqual(DEFAULT_SETTINGS);
  });

  it('fills settings missing from an older stored version with defaults', () => {
    const merged = mergeSettings({ maxTokens: 100, server: { apiKey: 'k' } });
    expect(merged.maxTokens).toBe(100);
    expect(merged.server).toEqual({ ...DEFAULT_SETTINGS.server, apiKey: 'k' });
    expect(merged.showThinking).toBe(DEFAULT_SETTINGS.showThinking);
  });

  it('updates nested server settings without losing the others', async () => {
    await updateSettings({ server: { baseUrl: 'http://127.0.0.1:1234' } });
    await updateSettings({ server: { model: 'm' }, maxTokens: 512 });
    const s = await loadSettings();
    expect(s.server).toEqual({ baseUrl: 'http://127.0.0.1:1234', apiKey: '', model: 'm' });
    expect(s.maxTokens).toBe(512);
  });

  it('merges agent settings field by field', async () => {
    await updateSettings({ agent: { maxSteps: 5 } });
    const s = await loadSettings();
    expect(s.agent).toEqual({ ...DEFAULT_SETTINGS.agent, maxSteps: 5 });
    expect(mergeSettings({ agent: { vision: 'off' } }).agent.reasoningEffort).toBe('low');
  });

  it('notifies watchers with merged settings', async () => {
    const seen = vi.fn();
    const unwatch = watchSettings(seen);
    await updateSettings({ showThinking: false });
    await vi.waitFor(() => {
      expect(seen).toHaveBeenCalled();
    });
    expect(seen.mock.lastCall?.[0]).toMatchObject({ showThinking: false, maxTokens: 4096 });
    unwatch();
  });

  it('defaults the theme to the system scheme and keeps a stored choice', async () => {
    expect(mergeSettings({}).appearance).toEqual({ theme: 'system' });
    await updateSettings({ appearance: { theme: 'dark' } });
    await updateSettings({ maxTokens: 512 });
    expect((await loadSettings()).appearance.theme).toBe('dark');
  });

  it('is configured only with a server URL and a model', () => {
    expect(isConfigured(DEFAULT_SETTINGS)).toBe(false);
    expect(isConfigured(mergeSettings({ server: { baseUrl: 'http://x', model: 'llama' } }))).toBe(
      true,
    );
  });
});

describe('applyEdits', () => {
  it('keeps changes made elsewhere while the form was open', () => {
    const base = mergeSettings({ permissions: { sites: { 'a.test': 'ask' } } });
    // The form changed the model and removed a.test, and added b.test.
    const edited = mergeSettings({
      server: { model: 'new-model' },
      permissions: { sites: { 'b.test': 'block' } },
    });
    // Meanwhile the panel allowed c.test and lowered the step limit.
    const latest = mergeSettings({
      agent: { maxSteps: 5 },
      permissions: { sites: { 'a.test': 'ask', 'c.test': 'allow' } },
    });
    const next = applyEdits(latest, base, edited);
    expect(next.server.model).toBe('new-model');
    expect(next.agent.maxSteps).toBe(5);
    expect(next.permissions.sites).toEqual({ 'b.test': 'block', 'c.test': 'allow' });
  });

  it('keeps a theme picked elsewhere when the form saves', () => {
    const base = mergeSettings({});
    const edited = mergeSettings({ maxTokens: 512 });
    const latest = mergeSettings({ appearance: { theme: 'light' } });
    const next = applyEdits(latest, base, edited);
    expect(next.appearance.theme).toBe('light');
    expect(next.maxTokens).toBe(512);
  });
});

import { beforeEach, describe, expect, it } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import {
  deleteShortcut,
  listShortcuts,
  matchShortcuts,
  saveShortcut,
  toShortcutName,
} from '../../../src/storage/shortcuts.ts';

describe('shortcuts', () => {
  beforeEach(() => {
    fakeBrowser.reset();
  });

  it('normalizes names', () => {
    expect(toShortcutName(' /Daily Standup! ')).toBe('daily-standup');
    expect(toShortcutName('!!!')).toBe('');
  });

  it('saves, sorts, updates and deletes', async () => {
    const b = await saveShortcut({ name: 'Weekly report', prompt: 'Write it', mode: 'chat' });
    await saveShortcut({
      name: 'check-prices',
      prompt: ' Check the prices ',
      mode: 'browse',
      startUrl: 'https://shop.example/deals',
    });
    expect((await listShortcuts()).map((s) => s.name)).toEqual(['check-prices', 'weekly-report']);
    expect((await listShortcuts())[0]).toMatchObject({
      prompt: 'Check the prices',
      startUrl: 'https://shop.example/deals',
    });

    await saveShortcut({ ...b, name: 'weekly', prompt: 'Write the weekly report' });
    const list = await listShortcuts();
    expect(list).toHaveLength(2);
    expect(list.find((s) => s.id === b.id)).toMatchObject({
      name: 'weekly',
      createdAt: b.createdAt,
    });

    await deleteShortcut(b.id);
    expect((await listShortcuts()).map((s) => s.name)).toEqual(['check-prices']);
  });

  it('rejects bad input with messages for the user', async () => {
    await saveShortcut({ name: 'a', prompt: 'x', mode: 'chat' });
    await expect(saveShortcut({ name: 'A', prompt: 'y', mode: 'chat' })).rejects.toThrow(
      "There's already a shortcut named /a.",
    );
    await expect(saveShortcut({ name: '', prompt: 'y', mode: 'chat' })).rejects.toThrow(/name/);
    await expect(saveShortcut({ name: 'b', prompt: ' ', mode: 'chat' })).rejects.toThrow(/prompt/);
    await expect(
      saveShortcut({ name: 'c', prompt: 'y', mode: 'browse', startUrl: 'javascript:alert(1)' }),
    ).rejects.toThrow(/full web address/);
    // Start pages only apply to browse shortcuts.
    const chat = await saveShortcut({ name: 'd', prompt: 'y', mode: 'chat', startUrl: 'x' });
    expect(chat.startUrl).toBeUndefined();
  });

  it('matches by prefix, then by substring', async () => {
    for (const name of ['report', 'prices', 'deploy-report']) {
      await saveShortcut({ name, prompt: name, mode: 'chat' });
    }
    const list = await listShortcuts();
    expect(matchShortcuts(list, 're').map((s) => s.name)).toEqual(['report', 'deploy-report']);
    expect(matchShortcuts(list, '').map((s) => s.name)).toHaveLength(3);
  });
});

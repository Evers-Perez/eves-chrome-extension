import { beforeEach, describe, expect, it } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import type { Turn } from '../../../src/agent/conversation.ts';
import {
  claimTabs,
  DEFAULT_SESSION,
  forgetTab,
  loadSession,
  panelTabId,
  replaceTab,
  resolveSessionKey,
  saveSession,
  sessionKeyFor,
  withoutTab,
  withReplacedTab,
  withTabs,
} from '../../../src/storage/tab-sessions.ts';

const turns = (text: string): Turn[] => [{ id: text, role: 'user', text }];

describe('tab sessions', () => {
  beforeEach(() => {
    fakeBrowser.reset();
  });

  it('reads the panel tab from the URL', () => {
    expect(panelTabId('?tab=12')).toBe(12);
    expect(panelTabId('?conversation=abc')).toBeNull();
    expect(panelTabId('?tab=')).toBeNull();
    expect(panelTabId('?tab=abc')).toBeNull();
    expect(panelTabId('')).toBeNull();
  });

  it('gives each tab its own session unless it joined another', () => {
    expect(sessionKeyFor({}, 5)).toBe('5');
    expect(sessionKeyFor({ '7': '5' }, 7)).toBe('5');
    expect(sessionKeyFor({ '7': '5' }, 8)).toBe('8');
  });

  it('adds tabs a run opens to its session, and never a tab to itself', () => {
    expect(withTabs({}, '5', [7, 8])).toEqual({ '7': '5', '8': '5' });
    expect(withTabs({ '7': '3' }, '5', [7])).toEqual({ '7': '5' });
    expect(withTabs({ '5': '3' }, '5', [5])).toEqual({});
  });

  it('drops a closed tab and the tabs that belonged to it', () => {
    const owners = { '7': '5', '8': '5', '9': '6' };
    expect(withoutTab(owners, 5)).toEqual({ '9': '6' });
    expect(withoutTab(owners, 7)).toEqual({ '8': '5', '9': '6' });
  });

  it('moves a replaced tab and its tabs to the new id', () => {
    expect(withReplacedTab({ '7': '5', '5': '3' }, 50, 5)).toEqual({ '7': '50', '50': '3' });
    expect(withReplacedTab({ '7': '5' }, 5, 7)).toEqual({});
  });

  it('keeps sessions apart, and switching back finds the first one', async () => {
    await saveSession('1', { conversationId: 'a', turns: turns('on tab 1'), writer: 'p' });
    await saveSession('2', { conversationId: 'b', turns: turns('on tab 2'), writer: 'p' });
    expect((await loadSession('1'))?.turns).toEqual(turns('on tab 1'));
    expect((await loadSession('2'))?.conversationId).toBe('b');
    expect(await loadSession('3')).toBeNull();
    expect(await loadSession(DEFAULT_SESSION)).toBeNull();
  });

  it('maps tabs a run opened to the session that started it', async () => {
    await claimTabs('1', [4]);
    await Promise.all([claimTabs('1', [5]), claimTabs('2', [6])]);
    expect(await resolveSessionKey(4)).toBe('1');
    expect(await resolveSessionKey(5)).toBe('1');
    expect(await resolveSessionKey(6)).toBe('2');
    expect(await resolveSessionKey(1)).toBe('1');
  });

  it('forgets a closed tab', async () => {
    await saveSession('1', { conversationId: 'a', turns: turns('x'), writer: 'p' });
    await claimTabs('1', [4]);
    await forgetTab(1);
    expect(await loadSession('1')).toBeNull();
    expect(await resolveSessionKey(4)).toBe('4');
  });

  it('moves a session when Chrome replaces its tab', async () => {
    await saveSession('1', { conversationId: 'a', turns: turns('x'), writer: 'p' });
    await claimTabs('1', [4]);
    await replaceTab(10, 1);
    expect(await loadSession('1')).toBeNull();
    expect((await loadSession('10'))?.conversationId).toBe('a');
    expect(await resolveSessionKey(4)).toBe('10');
  });
});

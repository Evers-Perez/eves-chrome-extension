import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import { toModelMessages } from '../../../src/agent/conversation.ts';
import { formatInvokedSkill } from '../../../src/agent/skills.ts';
import { pickGroupColor, taskGroupTitle } from '../../../src/browser/attention.ts';
import { isCanceled, mouseClick, resetCanceled } from '../../../src/browser/debugger.ts';
import {
  BRIDGE_OWNER,
  claimTab,
  forgetClaim,
  ownerOf,
  releaseTabs,
  TabBusyError,
  tabsOf,
  tabsOpenTo,
} from '../../../src/browser/tab-claims.ts';
import {
  addRunningTask,
  listRunningTasks,
  removeRunningTask,
  updateRunningTask,
} from '../../../src/storage/running.ts';

const { taskText } = await import('../../../src/browser/agent-runner.ts');

type OnDetach = Parameters<typeof fakeBrowser.debugger.onDetach.addListener>[0];

describe('tab ownership', () => {
  beforeEach(() => {
    for (const owner of ['a', 'b', BRIDGE_OWNER]) releaseTabs(owner);
  });

  it('gives a tab to one run at a time', () => {
    claimTab('a', 1);
    claimTab('a', 1);
    expect(() => {
      claimTab('b', 1);
    }).toThrow(TabBusyError);
    expect(() => {
      claimTab(BRIDGE_OWNER, 1);
    }).toThrow(/already working in this tab/);
    expect(ownerOf(1)).toBe('a');
  });

  it('releases only the ending run’s tabs', () => {
    claimTab('a', 1);
    claimTab('a', 2);
    claimTab('b', 3);
    expect(releaseTabs('a').sort()).toEqual([1, 2]);
    expect(tabsOf('b')).toEqual([3]);
    claimTab('b', 1);
    expect(ownerOf(1)).toBe('b');
  });

  it('forgets closed tabs', () => {
    claimTab('a', 5);
    forgetClaim(5);
    expect(ownerOf(5)).toBeUndefined();
  });
});

describe('the tabs no other run holds', () => {
  const held = new Map([
    [1, 'mine'],
    [3, 'another'],
    [4, BRIDGE_OWNER],
  ]);
  const open = (tabIds: number[]) => tabsOpenTo('mine', tabIds, (id) => held.get(id));

  it('are its own, such as the one it starts in, and those nobody holds', () => {
    expect(open([1, 2])).toEqual([1, 2]);
  });

  it('are not those of another task or of the bridge', () => {
    expect(open([1, 2, 3, 4])).toEqual([1, 2]);
  });

  it('are only among the tabs asked about', () => {
    expect(open([2])).toEqual([2]);
    expect(open([])).toEqual([]);
  });
});

describe('cancel on the debugging bar', () => {
  /** debugger.ts listens from its first attach on. */
  let detached: OnDetach | undefined;

  beforeEach(() => {
    vi.spyOn(fakeBrowser.debugger.onDetach, 'addListener').mockImplementation((listener) => {
      detached = listener;
    });
    vi.spyOn(fakeBrowser.debugger.onEvent, 'addListener').mockReturnValue();
    vi.spyOn(fakeBrowser.debugger, 'attach').mockResolvedValue();
    vi.spyOn(fakeBrowser.debugger, 'sendCommand').mockResolvedValue({} as never);
  });
  afterEach(() => {
    resetCanceled([1, 2]);
  });

  /** Eves clicks in the tab, and then the debugger leaves it. */
  const clickThenDetach = async (tabId: number, reason: Parameters<OnDetach>[1]) => {
    await mouseClick(tabId, 1, 1);
    detached?.({ tabId }, reason);
  };

  it('refuses clicks in that tab until it is forgotten there', async () => {
    await clickThenDetach(1, 'canceled_by_user');
    await clickThenDetach(2, 'canceled_by_user');
    expect([isCanceled(1), isCanceled(2)]).toEqual([true, true]);
    await expect(mouseClick(1, 1, 1)).rejects.toThrow(
      'The user stopped the agent from controlling this tab (Cancel on the debugging bar). Ask them before continuing.',
    );

    resetCanceled([1]);
    expect([isCanceled(1), isCanceled(2)]).toEqual([false, true]);
    await expect(mouseClick(1, 1, 1)).resolves.toBeUndefined();
    await expect(mouseClick(2, 1, 1)).rejects.toThrow(/The user stopped the agent/);
  });

  it('is not what happened when the debugger left for another reason', async () => {
    await clickThenDetach(1, 'target_closed');
    expect(isCanceled(1)).toBe(false);
  });
});

describe('telling runs apart', () => {
  it('names a group after the request', () => {
    expect(taskGroupTitle('Save the order.')).toBe('Save the order');
    expect(taskGroupTitle('can you please fix the signup form?')).toBe('Fix the signup form');
    expect(taskGroupTitle('Eves, could you find a cheap flight to Lisbon in May')).toBe(
      'Find a cheap flight to…',
    );
    expect(taskGroupTitle('Please')).toBe('Please');
    expect(taskGroupTitle('   ')).toBe('Eves');
  });

  it('takes the request from the last user message, without attachments', () => {
    expect(
      taskText([
        { role: 'user', content: 'First' },
        { role: 'assistant', content: 'ok' },
        {
          role: 'user',
          content: '<page title="Shop" url="https://x.test/">lots of text</page>\nCompare prices',
        },
      ]),
    ).toBe('Compare prices');
    expect(taskText([{ role: 'user', content: [{ type: 'text', text: 'Book it' }] }])).toBe(
      'Book it',
    );
  });

  describe.each([
    ['without reference files', []],
    ['with reference files', ['reference/example.md', 'notes.md']],
  ])('of a message sent with a skill %s', (_which, files) => {
    const skill = { name: 'table', instructions: 'Use a table.\n\nKeep it short.', files };
    const sent = (text: string) => toModelMessages([{ id: 'u1', role: 'user', text, skill }]);

    it('is what the person typed, in a message that is one string', () => {
      const messages = sent('Compare the prices');
      expect(messages[0]?.content).toBeTypeOf('string');
      expect(taskText(messages)).toBe('Compare the prices');
    });

    it('is what the person typed, in a message made of parts', () => {
      const content = [formatInvokedSkill(skill), 'Compare the prices'].map((text) => ({
        type: 'text' as const,
        text,
      }));
      expect(taskText([{ role: 'user', content }])).toBe('Compare the prices');
    });

    it('is empty when the person typed nothing', () => {
      expect(taskText(sent(''))).toBe('');
    });

    it('keeps the same words when the person typed them', () => {
      const typed = 'Why does it say "Follow its instructions."?';
      expect(taskText(sent(typed))).toBe(typed);
    });
  });

  it('picks a colour no running task uses', () => {
    expect(pickGroupColor([])).toBe('green');
    expect(pickGroupColor(['green'])).toBe('blue');
    expect(pickGroupColor(['green', 'blue'])).toBe('purple');
  });
});

describe('running tasks list', () => {
  beforeEach(() => {
    fakeBrowser.reset();
  });

  it('follows tasks as they start, wait and end', async () => {
    const base = { title: 'T', tabId: 1, status: 'working' as const };
    await Promise.all([
      addRunningTask({ ...base, id: 'a', startedAt: 1 }),
      addRunningTask({ ...base, id: 'b', startedAt: 2 }),
    ]);
    await updateRunningTask('b', { status: 'needs-you', tabId: 9 });
    await updateRunningTask('gone', { status: 'needs-you' });
    expect(await listRunningTasks()).toMatchObject([
      { id: 'a', status: 'working' },
      { id: 'b', status: 'needs-you', tabId: 9 },
    ]);
    await removeRunningTask('a');
    expect((await listRunningTasks()).map((t) => t.id)).toEqual(['b']);
  });
});

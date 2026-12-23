// @vitest-environment jsdom
// What a failed step tells the person in its closed row, from "Text for the
// person on a failed step" in docs/design/copy-deck-panel.md, and what the
// model gets for the same error. Each test runs a whole task: only the model
// and the browser are stand-ins, and the page scripts run in this document.
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import type { AssistantTurn } from '../../../src/agent/conversation.ts';
import type { AgentRunOptions } from '../../../src/browser/agent-runner.ts';
import { captureBitmap } from '../../../src/browser/capture.ts';
import { Message } from '../../../src/entrypoints/sidepanel/Message.tsx';
import type { PermissionSettings } from '../../../src/permissions/policy.ts';
import type { ChatMessage, Completion, CompletionRequest } from '../../../src/providers/types.ts';
import { loadConversation, saveConversation } from '../../../src/storage/history.ts';
import { updateSettings } from '../../../src/storage/settings.ts';

const model = vi.hoisted(() => ({ complete: vi.fn() }));
vi.mock('../../../src/providers/openai.ts', async (original) => ({
  ...(await original<object>()),
  ...model,
}));

const { resolveApproval, startAgentRun, stopAgentRun, UNATTENDED_APPROVAL_MS } =
  await import('../../../src/browser/agent-runner.ts');

const PAGE = 'https://shop.test/';

let tabId: number;
let count = 0;

beforeEach(async () => {
  fakeBrowser.reset();
  // Overloaded functions: the type of each spy is the callback form's.
  vi.spyOn(fakeBrowser.declarativeNetRequest, 'getDynamicRules').mockResolvedValue([] as never);
  vi.spyOn(fakeBrowser.declarativeNetRequest, 'updateDynamicRules').mockResolvedValue();
  vi.spyOn(fakeBrowser.scripting, 'executeScript').mockImplementation(((script: {
    func: (...args: unknown[]) => unknown;
    args: unknown[];
  }) => Promise.resolve([{ result: script.func(...script.args) }])) as never);
  await updateSettings({ server: { baseUrl: 'http://localhost:1', apiKey: '', model: 'mock' } });
  await openTab(PAGE);
  showPage('<button>Save</button>');
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  document.body.replaceChildren();
});

async function openTab(url: string): Promise<void> {
  tabId = (await fakeBrowser.tabs.create({ url })).id ?? -1;
}

/** Puts one element on the page, with the ref e1. This document draws nothing, so its size is set. */
function showPage(html: string, size = 20): void {
  document.body.innerHTML = html;
  const el = document.body.firstElementChild;
  if (!el) throw new Error('The page is empty');
  el.scrollIntoView = () => undefined;
  el.getBoundingClientRect = () => new DOMRect(0, 0, size, size);
  document.elementFromPoint = () => el;
  Object.assign(globalThis, { __evesRefs: { byRef: new Map([['e1', new WeakRef(el)]]) } });
}

const allow = (permissions: Partial<PermissionSettings>) => updateSettings({ permissions });

interface Scenario extends AgentRunOptions {
  /** What happens when Eves asks for approval. */
  onApproval?: (runId: string, approvalId: string) => void;
  /** What happens just before the model answers with the tool call. */
  beforeCall?: () => void;
  /** What happens when Eves asks for an address. The request itself always fails. */
  onFetch?: (runId: string, url: string) => void;
}

/** Runs a task whose model makes one tool call, and shows the reply. */
async function fail(name: string, args: Record<string, unknown>, scenario: Scenario = {}) {
  const { onApproval, beforeCall, onFetch, ...options } = scenario;
  const id = `run${String(++count)}`;
  vi.stubGlobal('fetch', (url: string | URL) => {
    onFetch?.(id, String(url));
    return Promise.reject(new Error('offline'));
  });
  const reply = (content: string, toolCalls: Completion['toolCalls'] = []): Completion => ({
    content,
    reasoning: '',
    toolCalls,
    finishReason: 'stop',
  });
  const sent: ChatMessage[][] = [];
  model.complete.mockImplementation((_server: unknown, req: CompletionRequest) => {
    sent.push(structuredClone(req.messages));
    if (sent.length > 1) return Promise.resolve(reply('Done.'));
    beforeCall?.();
    const call = { name, arguments: JSON.stringify(args) };
    return Promise.resolve(reply('', [{ id: 'c1', type: 'function', function: call }]));
  });
  const turn = await startAgentRun(
    id,
    [{ role: 'user', content: 'Save the order.' }],
    (event) => {
      if (event.type === 'agent.approval') onApproval?.(id, event.approval.approvalId);
    },
    { tabId, ...options },
  );
  return { ...show(turn), model: sent[1]?.at(-1)?.content };
}

/** The only step of a reply: its closed row, and the error in its details. */
function show(turn: AssistantTurn) {
  render(<Message showThinking turn={turn} />);
  const row = within(screen.getByRole('list', { name: 'Steps' })).getByRole('button');
  const closed = row.textContent;
  fireEvent.click(row);
  return { closed, details: document.querySelector('.step-error')?.textContent };
}

const deny = (runId: string, approvalId: string) => {
  resolveApproval(runId, approvalId, 'deny');
};

/** A failed step: its closed row, and the full error in the details and for the model. */
const failed = (closed: string, error: string) => ({
  closed,
  details: error,
  model: `Error: ${error}`,
});

describe('a step that was not allowed', () => {
  it('says you denied the action', async () => {
    expect(await fail('click', { ref: 'e1' }, { onApproval: deny })).toEqual(
      failed(
        'Click, failedYou denied this action.',
        'The user declined this action. Do not retry it; ask the user how to proceed.',
      ),
    );
  });

  it('says you denied the plan', async () => {
    await allow({ requirePlan: true });
    const plan = { steps: ['Save the order'], sites: ['shop.test'] };
    expect(await fail('propose_plan', plan, { onApproval: deny })).toEqual(
      failed(
        'Propose a plan, failedYou denied this plan.',
        'The user rejected the plan. Ask them what to change before trying again.',
      ),
    );
  });

  it('says you stopped the task while it asked', async () => {
    // The model gets nothing more: the task is over.
    expect(await fail('click', { ref: 'e1' }, { onApproval: stopAgentRun })).toEqual({
      closed: 'Click, failedYou stopped this task.',
      details: 'Stopped by the user.',
      model: undefined,
    });
  });

  it('says that a plan comes first', async () => {
    await allow({ requirePlan: true });
    expect(await fail('click', { ref: 'e1' })).toEqual(
      failed(
        'Click, failedEves needs you to approve a plan first.',
        'Before acting, call propose_plan with your plan and wait for the user to approve it.',
      ),
    );
  });

  it('names a blocked site, with the reason', async () => {
    await openTab('https://www.chase.com/');
    const reason =
      'chase.com is on the default blocklist (banking, payments and account security). You can allow it in the settings.';
    expect(await fail('read_page', {})).toEqual(
      failed(
        `Read the page, failedEves isn't allowed on chase.com. ${reason}`,
        `Not allowed on chase.com: ${reason}. Do not try to work around this; tell the user.`,
      ),
    );
  });

  it('names a site you blocked', async () => {
    await allow({ sites: { 'shop.test': 'block' } });
    expect(await fail('read_page', {})).toEqual(
      failed(
        "Read the page, failedEves isn't allowed on shop.test. You blocked this site.",
        'Not allowed on shop.test: the user blocked this site. Do not try to work around this; tell the user.',
      ),
    );
  });
});

describe('a step that could not use the page', () => {
  it.each([
    ['click', { ref: 'e9' }, 'Click', 'The page may have changed; call'],
    ['type', { ref: 'e9', text: 'Ada' }, 'Type', 'Call'],
    ['form_input', { ref: 'e9', value: 'Ada' }, 'Set field', 'Call'],
    ['upload_file', { ref: 'e9', name: 'a.txt', content: 'Ada' }, 'Upload', 'Call'],
  ])('says that %s could not find the element', async (tool, args, title, advice) => {
    expect(await fail(tool, args)).toEqual(
      failed(
        `${title}, failedEves couldn't find that on the page.`,
        `No element e9 on the page now. ${advice} read_page or find again.`,
      ),
    );
  });

  it('says that the element is not visible', async () => {
    showPage('<button>Save</button>', 0);
    expect(await fail('click', { ref: 'e1' })).toEqual(
      failed("Click, failedThat part of the page isn't visible.", 'Element e1 is not visible.'),
    );
  });

  it('says that the element is not a form field', async () => {
    expect(await fail('form_input', { ref: 'e1', value: 'Ada' })).toEqual(
      failed(
        "Set field, failedThat isn't a form field.",
        'Element e1 is not a form field; use click or type instead.',
      ),
    );
  });
});

describe('a step whose tab is gone', () => {
  const beforeCall = () => {
    // The fake browser's own tabs.remove throws, so the tab is only gone for whoever asks.
    vi.spyOn(fakeBrowser.tabs, 'get').mockRejectedValue(new Error(`No tab with id: ${tabId}.`));
  };

  it.each([
    ['read_page', {}, 'Read the page'],
    ['click', { ref: 'e1' }, 'Click'],
  ])('says so for %s, without the tab id', async (tool, args, title) => {
    expect(await fail(tool, args, { beforeCall })).toEqual(
      failed(`${title}, failedThe tab was closed.`, `Tab ${String(tabId)} no longer exists.`),
    );
  });

  it('says so for a window to resize', async () => {
    expect(await fail('resize_window', { width: 800, height: 600 }, { beforeCall })).toEqual(
      failed('Resize the window, failedThe tab was closed.', 'The tab no longer exists.'),
    );
  });

  it('says so for a screenshot, when the tab closes just before it', async () => {
    await expect(captureBitmap(999)).rejects.toMatchObject({
      message: 'Tab 999 no longer exists.',
      shown: 'The tab was closed.',
    });
  });

  it("says that a tab isn't part of the task", async () => {
    expect(await fail('switch_tab', { tabId: 999 })).toEqual(
      failed(
        "Switch tab, failedThat tab isn't part of this task.",
        "Tab 999 is not one of the agent's tabs. Use tabs_context to list them.",
      ),
    );
  });
});

describe('a step with nothing to tell the person', () => {
  it.each([
    ['a wrong argument', 'click', {}, 'Click', /^Give either "ref"/],
    ['a tool that does not exist', 'fly', {}, 'fly', /^There is no tool named "fly"/],
  ])('has an empty row for %s', async (_what, tool, args, title, error) => {
    const step = await fail(tool, args);
    expect(step.closed).toBe(`${title}, failed`);
    expect(step.details).toMatch(error);
    expect(step.model).toBe(`Error: ${step.details ?? ''}`);
  });

  it('has an empty row for an option a menu does not have', async () => {
    showPage('<select><option>Small</option></select>');
    await allow({ defaultPolicy: 'allow' });
    expect(await fail('form_input', { ref: 'e1', value: 'Huge' })).toEqual(
      failed('Set field, failed', 'No option "Huge". Options: Small'),
    );
  });

  it('has an empty row for a page with no address yet', async () => {
    vi.spyOn(fakeBrowser.tabs, 'get').mockResolvedValue({ id: tabId, url: '' } as never);
    expect((await fail('read_page', {})).closed).toBe('Read the page, failed');
  });

  // Nobody pressed Deny, so the row does not say that you did.
  it.each([
    ['an action', 'click', { ref: 'e1' }, 'Click', /^The user declined this action\./],
    [
      'a plan',
      'propose_plan',
      { steps: ['Save'], sites: [] },
      'Propose a plan',
      /^The user rejected the plan\./,
    ],
  ])('has an empty row for %s nobody answered', async (_what, tool, args, title, error) => {
    await allow({ requirePlan: tool === 'propose_plan' });
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const step = await fail(tool, args, {
      conversationId: 'c1',
      unattended: true,
      onApproval: () => {
        // The time limit starts right after the question.
        queueMicrotask(() => vi.advanceTimersByTime(UNATTENDED_APPROVAL_MS));
      },
    });
    expect(step.closed).toBe(`${title}, failed`);
    expect(step.details).toMatch(error);
    expect(step.model).toBe(`Error: ${step.details ?? ''}`);
  });

  it('leaves a step that Stop cut off unfinished', async () => {
    showPage('<input type="file" aria-label="Report">');
    const file = 'https://shop.test/report.csv';
    const step = await fail(
      'upload_file',
      { ref: 'e1', url: file },
      {
        onFetch: (runId, url) => {
          if (url === file) stopAgentRun(runId);
        },
      },
    );
    expect(step).toEqual({ closed: 'Upload, working', details: undefined, model: undefined });
  });

  it('opens a conversation saved before steps had a text for the person', async () => {
    const turn: AssistantTurn = {
      id: 'a1',
      role: 'assistant',
      content: '',
      reasoning: '',
      status: 'done',
      startedAt: 0,
      steps: [
        {
          id: 'a1:1',
          kind: 'tool',
          name: 'click',
          args: { ref: 'e12' },
          status: 'error',
          error: 'Element e12 is not visible.',
        },
      ],
    };
    await saveConversation('old', [turn]);
    const [saved] = (await loadConversation('old')) ?? [];
    expect(show(saved as AssistantTurn)).toEqual({
      closed: 'Click, failed',
      details: 'Element e12 is not visible.',
    });
  });
});

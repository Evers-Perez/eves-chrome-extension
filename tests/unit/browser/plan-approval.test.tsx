// @vitest-environment jsdom
// What a plan approval promises, against what the task then does. The text is
// from docs/design/copy-deck-panel.md.
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import { applyToTurn, startAssistantTurn } from '../../../src/agent/conversation.ts';
import type { BackgroundEvent } from '../../../src/agent/protocol.ts';
import { Message } from '../../../src/entrypoints/sidepanel/Message.tsx';
import type { ApprovalRequest } from '../../../src/permissions/gate.ts';
import type { PermissionSettings } from '../../../src/permissions/policy.ts';
import { updateSettings } from '../../../src/storage/settings.ts';
import type { ToolContext } from '../../../src/tools/types.ts';

const loop = vi.hoisted(() => ({ runAgent: vi.fn() }));
vi.mock('../../../src/agent/loop.ts', () => loop);

const { resolveApproval, startAgentRun } = await import('../../../src/browser/agent-runner.ts');

const allow = (permissions: Partial<PermissionSettings>) => updateSettings({ permissions });

beforeEach(async () => {
  fakeBrowser.reset();
  loop.runAgent.mockReset();
  vi.stubGlobal('fetch', () => Promise.reject(new Error('offline')));
  // Overloaded functions: the type of each spy is the callback form's.
  vi.spyOn(fakeBrowser.declarativeNetRequest, 'getDynamicRules').mockResolvedValue([] as never);
  vi.spyOn(fakeBrowser.declarativeNetRequest, 'updateDynamicRules').mockResolvedValue();
  await updateSettings({ server: { baseUrl: 'http://localhost:1', apiKey: '', model: 'mock' } });
  await allow({ requirePlan: true });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

let count = 0;
/** Runs `task` as the model would, approving whatever it asks. Returns what it asked, in order. */
async function asked(task: (ctx: ToolContext) => Promise<void>): Promise<ApprovalRequest[]> {
  const requests: ApprovalRequest[] = [];
  let failure: unknown;
  loop.runAgent.mockImplementation(async (_run, deps: { toolContext: ToolContext }) => {
    await task(deps.toolContext).catch((err: unknown) => (failure = err));
  });
  const id = `plan${String(++count)}`;
  const tab = await fakeBrowser.tabs.create({ url: 'https://shop.test/' });
  const broadcast = (event: BackgroundEvent) => {
    if (event.type !== 'agent.approval') return;
    requests.push(event.approval);
    resolveApproval(id, event.approval.approvalId, event.approval.plan ? 'task' : 'once');
  };
  await startAgentRun(id, [{ role: 'user', content: 'Buy a rock' }], broadcast, { tabId: tab.id });
  if (failure) throw failure as Error;
  return requests;
}

/** What the panel shows for a request. */
function shown(approval: ApprovalRequest | undefined): string {
  if (!approval) throw new Error('Eves did not ask');
  const turn = applyToTurn(startAssistantTurn('a1'), {
    type: 'agent.approval',
    id: 'a1',
    approval,
  });
  render(<Message showThinking turn={turn} onApprove={() => undefined} />);
  return screen.getByRole('alertdialog', { name: 'Approve this plan?' }).textContent;
}

const propose = (ctx: ToolContext, sites = ['shop.test']) =>
  ctx.proposePlan?.({ steps: ['Buy the rock'], sites }) ?? Promise.resolve();

const buy = (ctx: ToolContext) =>
  ctx.authorize({
    kind: 'act',
    tool: 'click',
    url: 'https://shop.test/',
    description: 'Click "Buy now"',
    target: { role: 'button', name: 'Buy now' },
  });

const FIRST = 'Eves may act on shop.test without asking each time.';
const PROMISE =
  'It still asks when it notices a step that enters a password, uploads a file or clicks a button that says buy, delete or send.';

describe('a plan approval', () => {
  it('says what it still asks about when the setting is on, and Eves asks', async () => {
    await allow({ confirmRisky: true });
    const [plan, risky] = await asked(async (ctx) => {
      await propose(ctx);
      await buy(ctx);
    });
    const text = shown(plan);
    expect(text).toContain(`${FIRST} ${PROMISE}`);
    expect(text).not.toMatch(/risky|each action/i);
    expect(risky?.risk).toMatch(/spends money/);
  });

  it('leaves that sentence out when the setting is off, and Eves does not ask', async () => {
    await allow({ confirmRisky: false });
    const [plan, ...later] = await asked(async (ctx) => {
      await propose(ctx);
      await buy(ctx);
    });
    const text = shown(plan);
    expect(text).toContain(FIRST);
    expect(text).not.toContain(PROMISE);
    expect(text).not.toMatch(/risky/i);
    expect(later).toEqual([]);
  });

  it('goes by the setting as it is when the plan is proposed', async () => {
    await allow({ confirmRisky: true });
    const [plan] = await asked(async (ctx) => {
      await allow({ confirmRisky: false });
      await propose(ctx);
    });
    const text = shown(plan);
    expect(text).toContain(FIRST);
    expect(text).not.toContain(PROMISE);
  });

  it('says nothing about what it asks when the plan names no site', async () => {
    const [plan] = await asked((ctx) => propose(ctx, []));
    const text = shown(plan);
    expect(text).toContain('No sites to act on.');
    expect(text).not.toContain(PROMISE);
  });

  it('is approved or denied', async () => {
    const [plan] = await asked(propose);
    shown(plan);
    expect(screen.getAllByRole('button').map((b) => b.textContent)).toEqual([
      'Approve plan',
      'Deny',
    ]);
  });
});

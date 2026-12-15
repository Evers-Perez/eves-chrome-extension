import { describe, expect, it, vi } from 'vitest';
import {
  PermissionGate,
  type AccessRequest,
  type ApprovalDecision,
} from '../../../src/permissions/gate.ts';
import { DEFAULT_PERMISSIONS, type PermissionSettings } from '../../../src/permissions/policy.ts';
import { riskOf } from '../../../src/permissions/risk.ts';
import { ToolError } from '../../../src/tools/types.ts';

function setup(patch: Partial<PermissionSettings> = {}, answers: ApprovalDecision[] = []) {
  const settings: PermissionSettings = { ...DEFAULT_PERMISSIONS, ...patch };
  const ask = vi.fn(() => Promise.resolve(answers.shift() ?? 'deny'));
  const allowSite = vi.fn((site: string) => {
    settings.sites = { ...settings.sites, [site]: 'allow' };
    return Promise.resolve();
  });
  const gate = new PermissionGate({ settings: () => settings, ask, allowSite });
  return { gate, ask, allowSite, settings };
}

const click = (url: string, name = 'Next page'): AccessRequest => ({
  kind: 'act',
  tool: 'click',
  url,
  description: `Click "${name}"`,
  target: { role: 'button', name },
});

describe('PermissionGate', () => {
  it('lets the agent read and navigate on ask sites without prompting', async () => {
    const { gate, ask } = setup();
    await gate.authorize({
      kind: 'read',
      tool: 'read_page',
      url: 'https://a.test/',
      description: '',
    });
    await gate.authorize({
      kind: 'navigate',
      tool: 'navigate',
      url: 'https://b.test/',
      description: '',
    });
    expect(ask).not.toHaveBeenCalled();
  });

  it('refuses everything on blocked sites, with a reason for the model', async () => {
    const { gate, ask } = setup();
    const read = gate.authorize({
      kind: 'read',
      tool: 'find',
      url: 'https://paypal.com/',
      description: '',
    });
    await expect(read).rejects.toThrow(ToolError);
    await expect(read).rejects.toThrow(/blocklist/);
    expect(ask).not.toHaveBeenCalled();
  });

  it('asks before acting on ask sites', async () => {
    const { gate, ask } = setup({}, ['once', 'deny']);
    await gate.authorize(click('https://a.test/'));
    expect(ask).toHaveBeenCalledWith(expect.objectContaining({ site: 'a.test', tool: 'click' }));
    await expect(gate.authorize(click('https://a.test/'))).rejects.toThrow(/declined/);
  });

  it('remembers "for this task" and "always" per site', async () => {
    const { gate, ask, allowSite, settings } = setup({}, ['task', 'always']);
    await gate.authorize(click('https://a.test/'));
    await gate.authorize(click('https://a.test/other'));
    expect(ask).toHaveBeenCalledTimes(1);

    await gate.authorize(click('https://b.test/'));
    expect(allowSite).toHaveBeenCalledWith('b.test');
    expect(settings.sites['b.test']).toBe('allow');
    await gate.authorize(click('https://b.test/'));
    expect(ask).toHaveBeenCalledTimes(2);
  });

  it('does not ask on allowed sites, except for risky actions', async () => {
    const { gate, ask } = setup({ sites: { 'shop.test': 'allow' } }, ['always']);
    await gate.authorize(click('https://shop.test/'));
    expect(ask).not.toHaveBeenCalled();

    await gate.authorize(click('https://shop.test/', 'Place order'));
    expect(ask).toHaveBeenCalledWith(
      expect.objectContaining({ risk: expect.stringMatching(/spends money/) as string }),
    );
    // Approval of a risky action never becomes a standing permission.
    await gate.authorize(click('https://shop.test/', 'Place order')).catch(() => undefined);
    expect(ask).toHaveBeenCalledTimes(2);
  });

  it('can skip risky confirmations when the user turns them off', async () => {
    const { gate, ask } = setup({ sites: { 'shop.test': 'allow' }, confirmRisky: false });
    await gate.authorize(click('https://shop.test/', 'Delete account'));
    expect(ask).not.toHaveBeenCalled();
  });

  it('requires an approved plan before acting when set', async () => {
    const { gate, ask } = setup({ requirePlan: true });
    await expect(gate.authorize(click('https://a.test/'))).rejects.toThrow(/propose_plan/);
    gate.approvePlan(['a.test']);
    await gate.authorize(click('https://www.a.test/'));
    expect(ask).not.toHaveBeenCalled();
    // Sites outside the plan still prompt.
    await expect(gate.authorize(click('https://b.test/'))).rejects.toThrow(/declined/);
  });

  // Auto, the panel's switch, is the "Other sites: allow" default.
  describe('in Auto', () => {
    const auto: Partial<PermissionSettings> = { defaultPolicy: 'allow' };

    it('acts without asking on sites that would ask, and on allowed sites', async () => {
      const { gate, ask } = setup({ ...auto, sites: { 'shop.test': 'allow' } });
      await gate.authorize(click('https://a.test/'));
      await gate.authorize(click('https://shop.test/'));
      expect(ask).not.toHaveBeenCalled();
    });

    it('still asks on a site explicitly set to Ask', async () => {
      const { gate, ask } = setup({ ...auto, sites: { 'careful.test': 'ask' } });
      await expect(gate.authorize(click('https://careful.test/'))).rejects.toThrow(/declined/);
      expect(ask).toHaveBeenCalledWith(expect.objectContaining({ site: 'careful.test' }));
    });

    it('still refuses blocked sites and the blocklist', async () => {
      const { gate, ask } = setup({ ...auto, sites: { 'news.test': 'block' } });
      await expect(gate.authorize(click('https://news.test/'))).rejects.toThrow(/Not allowed/);
      await expect(gate.authorize(click('https://paypal.com/'))).rejects.toThrow(/blocklist/);
      expect(ask).not.toHaveBeenCalled();
    });

    it('still confirms risky actions while that setting is on', async () => {
      const { gate, ask } = setup(auto, ['once']);
      await gate.authorize(click('https://a.test/', 'Place order'));
      expect(ask).toHaveBeenCalledWith(
        expect.objectContaining({ risk: expect.stringMatching(/spends money/) as string }),
      );
    });

    it('still requires an approved plan when set', async () => {
      const { gate } = setup({ ...auto, requirePlan: true });
      await expect(gate.authorize(click('https://a.test/'))).rejects.toThrow(/propose_plan/);
    });
  });
});

describe('riskOf', () => {
  const url = 'https://shop.test/products';
  it.each([
    ['Buy now', /spends money/],
    ['Proceed to checkout', /spends money/],
    ['Delete', /deletes/],
    ['Send', /sends or publishes/],
    ['Start free trial', /subscription/],
  ])('flags clicking "%s"', (name, reason) => {
    expect(riskOf({ tool: 'click', url, target: { role: 'button', name } })).toMatch(reason);
  });

  it('reads as a sentence after "This"', () => {
    const reason = riskOf({ tool: 'click', url, target: { role: 'button', name: 'Send message' } });
    expect(`This ${reason ?? ''}.`).toBe('This sends or publishes something.');
  });

  it('flags typing into sensitive fields, not ordinary ones', () => {
    expect(
      riskOf({ tool: 'type', url, target: { role: 'textbox', name: 'Card number' }, text: '4' }),
    ).toMatch(/sensitive/);
    expect(
      riskOf({ tool: 'type', url, target: { role: 'textbox', name: 'x', inputType: 'password' } }),
    ).toMatch(/sensitive/);
    expect(riskOf({ tool: 'type', url, target: { role: 'textbox', name: 'Search' } })).toBeNull();
  });

  it('always flags uploads', () => {
    expect(riskOf({ tool: 'upload_file', url })).toMatch(/sends a file/);
  });

  it('flags acting on payment pages and leaves ordinary clicks alone', () => {
    expect(riskOf({ tool: 'click', url: 'https://shop.test/checkout/step-2' })).toMatch(/checkout/);
    expect(riskOf({ tool: 'click', url, target: { role: 'link', name: 'Next page' } })).toBeNull();
  });
});

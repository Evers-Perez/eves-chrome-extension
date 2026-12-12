import { describe, expect, it } from 'vitest';
import {
  DEFAULT_PERMISSIONS,
  policyFor,
  siteFromInput,
  type PermissionSettings,
} from '../../../src/permissions/policy.ts';

const settings = (patch: Partial<PermissionSettings> = {}): PermissionSettings => ({
  ...DEFAULT_PERMISSIONS,
  ...patch,
});

describe('policyFor', () => {
  it('asks by default', () => {
    expect(policyFor('https://www.example.com/a', settings())).toEqual({
      policy: 'ask',
      site: 'example.com',
    });
  });

  it('blocks the default blocklist and its subdomains', () => {
    const d = policyFor('https://secure.chase.com/login', settings());
    expect(d.policy).toBe('block');
    expect(d.site).toBe('chase.com');
    expect(d.reason).toMatch(/blocklist/);
    expect(policyFor('https://notchase.com/', settings()).policy).toBe('ask');
  });

  it('lets user entries override the blocklist and the default', () => {
    const s = settings({ sites: { 'chase.com': 'allow', 'example.com': 'block' } });
    expect(policyFor('https://chase.com/', s).policy).toBe('allow');
    expect(policyFor('https://shop.example.com/', s).policy).toBe('block');
  });

  it('uses the most specific entry', () => {
    const s = settings({ sites: { 'example.com': 'block', 'docs.example.com': 'allow' } });
    expect(policyFor('https://docs.example.com/x', s).policy).toBe('allow');
    expect(policyFor('https://api.example.com/x', s).policy).toBe('block');
  });

  it('can turn the blocklist off and allow by default', () => {
    const s = settings({ useBlocklist: false, defaultPolicy: 'allow' });
    expect(policyFor('https://paypal.com/', s).policy).toBe('allow');
  });

  it('blocks anything that is not a website', () => {
    expect(policyFor('chrome://settings', settings()).policy).toBe('block');
    expect(policyFor('not a url', settings()).policy).toBe('block');
  });
});

describe('siteFromInput', () => {
  it('extracts a hostname from what users type', () => {
    expect(siteFromInput('https://www.Example.com/path')).toBe('example.com');
    expect(siteFromInput('docs.example.com')).toBe('docs.example.com');
    expect(siteFromInput('localhost:3000')).toBe('localhost');
    expect(siteFromInput('nonsense')).toBeNull();
    expect(siteFromInput('  ')).toBeNull();
  });
});

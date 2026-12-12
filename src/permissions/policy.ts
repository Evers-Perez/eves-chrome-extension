// Per-site permissions for the agent.
//
//   allow  the agent may read and act without asking
//   ask    the agent may read; each action needs the user's approval
//   block  the agent may not read or act on the site at all
//
// Sites the user has not set fall back to the default (ask, unless changed),
// except those on the built-in blocklist: banking, payments, password
// managers and account security pages, where a mistaken click is costly.

export type SitePolicy = 'allow' | 'ask' | 'block';

export interface PermissionSettings {
  /** Policy for sites without their own entry. */
  defaultPolicy: 'ask' | 'allow';
  /** Hostname (and its subdomains) to policy. */
  sites: Record<string, SitePolicy>;
  /** Apply the built-in blocklist to sites without their own entry. */
  useBlocklist: boolean;
  /** Ask before purchases, deletions, sending and similar, even on allowed sites. */
  confirmRisky: boolean;
  /** The agent proposes a plan, and the user approves it, before acting. */
  requirePlan: boolean;
}

export const DEFAULT_PERMISSIONS: PermissionSettings = {
  defaultPolicy: 'ask',
  sites: {},
  useBlocklist: true,
  confirmRisky: true,
  requirePlan: false,
};

/** Domains blocked unless the user allows them. Subdomains are included. */
export const DEFAULT_BLOCKLIST: readonly string[] = [
  // Payments and money transfer
  'paypal.com',
  'venmo.com',
  'wise.com',
  'stripe.com',
  'pay.google.com',
  'wallet.google.com',
  'coinbase.com',
  'binance.com',
  'kraken.com',
  // Banks (a few large ones; users can add their own)
  'chase.com',
  'bankofamerica.com',
  'wellsfargo.com',
  'citi.com',
  'capitalone.com',
  'americanexpress.com',
  'hsbc.com',
  'barclays.co.uk',
  'santander.com',
  'bbva.com',
  'revolut.com',
  'n26.com',
  'schwab.com',
  'fidelity.com',
  'vanguard.com',
  'robinhood.com',
  // Password managers and account security
  'accounts.google.com',
  'myaccount.google.com',
  'passwords.google.com',
  'account.live.com',
  'account.microsoft.com',
  'login.microsoftonline.com',
  'appleid.apple.com',
  'account.apple.com',
  '1password.com',
  'bitwarden.com',
  'lastpass.com',
  'dashlane.com',
  'keepersecurity.com',
  // Government identity and tax
  'irs.gov',
  'login.gov',
  'id.me',
  'ssa.gov',
  'gov.uk',
];

/** Lower-cases a host and drops "www.", for matching. */
export function normalizeHost(host: string): string {
  return host
    .trim()
    .toLowerCase()
    .replace(/^www\./, '')
    .replace(/\.$/, '');
}

/** Turns what a user typed ("https://www.Example.com/x") into a hostname. */
export function siteFromInput(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;
  try {
    const url = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`);
    if (!url.hostname.includes('.') && url.hostname !== 'localhost') return null;
    return normalizeHost(url.hostname);
  } catch {
    return null;
  }
}

function matches(host: string, domain: string): boolean {
  return host === domain || host.endsWith(`.${domain}`);
}

/** The most specific entry wins: a.b.example.com beats example.com. */
function lookup(host: string, entries: Iterable<string>): string | undefined {
  let best: string | undefined;
  for (const domain of entries) {
    if (matches(host, domain) && (!best || domain.length > best.length)) best = domain;
  }
  return best;
}

export interface PolicyDecision {
  policy: SitePolicy;
  /** The site the decision is about, for prompts ("Allow on example.com?"). */
  site: string;
  /** Why, when the decision is a block. */
  reason?: string;
}

export function policyFor(url: string, settings: PermissionSettings): PolicyDecision {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return { policy: 'block', site: url, reason: 'Not a valid web address.' };
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return { policy: 'block', site: parsed.protocol, reason: 'Only websites can be used.' };
  }
  const host = normalizeHost(parsed.hostname);

  const own = lookup(host, Object.keys(settings.sites));
  if (own) return { policy: settings.sites[own] ?? settings.defaultPolicy, site: own };

  if (settings.useBlocklist) {
    const blocked = lookup(host, DEFAULT_BLOCKLIST);
    if (blocked) {
      return {
        policy: 'block',
        site: blocked,
        reason: `${blocked} is on the default blocklist (banking, payments and account security). You can allow it in the settings.`,
      };
    }
  }
  return { policy: settings.defaultPolicy, site: host };
}

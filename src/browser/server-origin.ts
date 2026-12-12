// Ollama refuses requests whose Origin header is not on its allow list, and a
// chrome-extension:// origin is not on it by default (403). Rather than ask
// every user to change OLLAMA_ORIGINS, the extension removes the Origin header
// from its own requests to the configured server.
//
// The rule is scoped twice: to the server's URL prefix and to requests the
// extension itself starts. Web pages' requests to the server are untouched,
// so the server's own protection against sites calling it still holds.
import { browser, type Browser } from 'wxt/browser';
import { serverRoot } from '../providers/openai.ts';

type Rule = Browser.declarativeNetRequest.Rule;

export const SERVER_ORIGIN_RULE_ID = 1;

/** Builds the rule for a server, or null if the URL is not http(s). */
export function buildServerOriginRule(baseUrl: string, extensionId: string): Rule | null {
  const root = serverRoot(baseUrl);
  let url: URL;
  try {
    url = new URL(root);
  } catch {
    return null;
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;

  // urlFilter treats * ^ | as special; a server URL should not contain them.
  const prefix = `${url.origin}${url.pathname.replace(/\/$/, '')}/`;
  if (/[*^|]/.test(prefix)) return null;

  return {
    id: SERVER_ORIGIN_RULE_ID,
    priority: 1,
    action: {
      type: 'modifyHeaders',
      requestHeaders: [{ header: 'origin', operation: 'remove' }],
    },
    condition: {
      urlFilter: `|${prefix}`,
      initiatorDomains: [extensionId],
      resourceTypes: ['xmlhttprequest', 'other'],
    },
  };
}

/** Replaces the dynamic rule with one for the given server URL. */
export async function syncServerOriginRule(baseUrl: string): Promise<void> {
  const rule = buildServerOriginRule(baseUrl, browser.runtime.id);
  await browser.declarativeNetRequest.updateDynamicRules({
    removeRuleIds: [SERVER_ORIGIN_RULE_ID],
    addRules: rule ? [rule] : [],
  });
}

/**
 * Makes sure the installed rule targets this server before a request goes
 * out. Settings can change moments before a request (and the settings page
 * may point the rule at a URL it is testing), so this checks the rule that is
 * actually installed rather than trusting a cache.
 */
export async function ensureServerOriginRule(baseUrl: string): Promise<void> {
  const expected = buildServerOriginRule(baseUrl, browser.runtime.id);
  const [installed] = await browser.declarativeNetRequest.getDynamicRules({
    ruleIds: [SERVER_ORIGIN_RULE_ID],
  });
  if (installed?.condition.urlFilter === expected?.condition.urlFilter) return;
  await syncServerOriginRule(baseUrl);
}

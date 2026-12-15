import { useId, useState } from 'react';
import {
  DEFAULT_BLOCKLIST,
  siteFromInput,
  type PermissionSettings,
  type SitePolicy,
} from '../../permissions/policy.ts';

const POLICY_LABELS: Record<SitePolicy, string> = {
  allow: 'Allow',
  ask: 'Ask',
  block: 'Block',
};

export function SitePermissions(props: {
  value: PermissionSettings;
  onChange: (patch: Partial<PermissionSettings>) => void;
}) {
  const { value, onChange } = props;
  const [input, setInput] = useState('');
  const [policy, setPolicy] = useState<SitePolicy>('allow');
  const [error, setError] = useState<string | null>(null);
  const inputId = useId();
  const policyId = useId();
  const defaultId = useId();
  const sites = Object.entries(value.sites).sort(([a], [b]) => a.localeCompare(b));

  function add() {
    const site = siteFromInput(input);
    if (!site) {
      setError('Enter a site like example.com.');
      return;
    }
    setError(null);
    setInput('');
    onChange({ sites: { ...value.sites, [site]: policy } });
  }

  function setSite(site: string, next: SitePolicy | null) {
    const { [site]: _old, ...rest } = value.sites;
    onChange({ sites: next ? { ...rest, [site]: next } : rest });
  }

  return (
    <>
      <div className="field">
        <label htmlFor={defaultId}>Other sites</label>
        <select
          id={defaultId}
          value={value.defaultPolicy}
          onChange={(e) => {
            onChange({ defaultPolicy: e.target.value as PermissionSettings['defaultPolicy'] });
          }}
        >
          <option value="ask">Ask before acting (Ask)</option>
          <option value="allow">Allow acting without asking (Auto)</option>
        </select>
        <p className="muted small">
          Reading pages and navigating never need approval. Clicking, typing and pressing keys do,
          unless the site is allowed. The Ask / Auto switch in the side panel changes this too.
        </p>
      </div>

      {sites.length > 0 && (
        <ul className="site-list" aria-label="Site permissions">
          {sites.map(([site, p]) => (
            <li key={site}>
              <span className="site-name">{site}</span>
              <select
                aria-label={`Permission for ${site}`}
                value={p}
                onChange={(e) => {
                  setSite(site, e.target.value as SitePolicy);
                }}
              >
                {(Object.keys(POLICY_LABELS) as SitePolicy[]).map((k) => (
                  <option key={k} value={k}>
                    {POLICY_LABELS[k]}
                  </option>
                ))}
              </select>
              <button
                type="button"
                className="ghost"
                aria-label={`Remove ${site}`}
                onClick={() => {
                  setSite(site, null);
                }}
              >
                Remove
              </button>
            </li>
          ))}
        </ul>
      )}

      <div className="row site-add">
        <div className="field grow">
          <label htmlFor={inputId}>Add a site</label>
          <input
            id={inputId}
            placeholder="example.com"
            value={input}
            onChange={(e) => {
              setInput(e.target.value);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                add();
              }
            }}
          />
        </div>
        <div className="field">
          <label htmlFor={policyId}>Permission</label>
          <select
            id={policyId}
            value={policy}
            onChange={(e) => {
              setPolicy(e.target.value as SitePolicy);
            }}
          >
            {(Object.keys(POLICY_LABELS) as SitePolicy[]).map((k) => (
              <option key={k} value={k}>
                {POLICY_LABELS[k]}
              </option>
            ))}
          </select>
        </div>
        <button type="button" onClick={add}>
          Add
        </button>
      </div>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}

      <label className="check">
        <input
          type="checkbox"
          checked={value.useBlocklist}
          onChange={(e) => {
            onChange({ useBlocklist: e.target.checked });
          }}
        />
        <span>
          Block banking, payment and account security sites unless I allow them (
          {String(DEFAULT_BLOCKLIST.length)} sites)
        </span>
      </label>
      <label className="check">
        <input
          type="checkbox"
          checked={value.confirmRisky}
          onChange={(e) => {
            onChange({ confirmRisky: e.target.checked });
          }}
        />
        <span>Always confirm purchases, deletions, sending and entering passwords</span>
      </label>
      <label className="check">
        <input
          type="checkbox"
          checked={value.requirePlan}
          onChange={(e) => {
            onChange({ requirePlan: e.target.checked });
          }}
        />
        <span>Ask the model for a plan to approve before it acts</span>
      </label>
    </>
  );
}

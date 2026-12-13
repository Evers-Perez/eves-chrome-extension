import { useEffect, useState } from 'react';
import { browser } from 'wxt/browser';
import { bridgeStatusItem, type BridgeStatus } from '../../bridge/connection.ts';
import { loadSettings, updateSettings, watchSettings } from '../../storage/settings.ts';

function describe(status: BridgeStatus, enabled: boolean): string {
  if (!enabled) return 'Off.';
  switch (status.state) {
    case 'off':
    case 'connecting':
      return 'Connecting…';
    case 'connected':
      return status.clients.length
        ? `Connected. In use by: ${status.clients.join(', ')}.`
        : 'Connected. No app is using it right now.';
    case 'unavailable':
      return status.message;
  }
}

function Command({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="command">
      <code>{text}</code>
      <button
        type="button"
        className="ghost"
        onClick={() => {
          void navigator.clipboard.writeText(text).then(() => {
            setCopied(true);
          });
        }}
      >
        {copied ? 'Copied' : 'Copy'}
      </button>
    </div>
  );
}

/** The MCP bridge switch, its status, and how to set it up. */
export function Bridge() {
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [status, setStatus] = useState<BridgeStatus>({ state: 'off' });

  useEffect(() => {
    void loadSettings().then((s) => {
      setEnabled(s.bridgeEnabled);
    });
    const unwatchSettings = watchSettings((s) => {
      setEnabled(s.bridgeEnabled);
    });
    void bridgeStatusItem.getValue().then(setStatus);
    const unwatchStatus = bridgeStatusItem.watch(setStatus);
    return () => {
      unwatchSettings();
      unwatchStatus();
    };
  }, []);

  if (enabled === null) return null;
  const connected = enabled && status.state === 'connected';

  return (
    <>
      <label className="check">
        <input
          type="checkbox"
          checked={enabled}
          onChange={(e) => {
            const on = e.target.checked;
            setEnabled(on);
            void updateSettings({ bridgeEnabled: on });
          }}
        />
        Let other apps use the browser through Eves
      </label>
      <p className={status.state === 'unavailable' && enabled ? 'error' : 'muted'} role="status">
        {describe(status, enabled)}
      </p>
      <details open={!connected}>
        <summary>Set up the bridge</summary>
        <ol className="steps">
          <li>
            Install <a href="https://nodejs.org">Node.js</a> 22 or later, and download{' '}
            <code>eves-bridge.mjs</code> from the same release as Eves.
          </li>
          <li>
            Register it with your browsers (run this where you saved the file):
            <Command text={`node eves-bridge.mjs install --extension-id ${browser.runtime.id}`} />
          </li>
          <li>Restart the browser, and turn on the switch above.</li>
          <li>
            Add Eves to your MCP client. This prints the entry to add:
            <Command text="node eves-bridge.mjs config" />
          </li>
        </ol>
      </details>
    </>
  );
}

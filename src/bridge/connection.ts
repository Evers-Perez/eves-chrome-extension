// Keeps Eves connected to the bridge's native host while the bridge is on, and
// answers the requests that arrive through it. Chrome starts the host when
// Eves connects and keeps this service worker alive while the port is open.
import { browser, type Browser } from 'wxt/browser';
import { storage } from 'wxt/utils/storage';
import { loadSettings, watchSettings, type Settings } from '../storage/settings.ts';
import { HOST_NAME, isBridgeRequest, type BridgeResponse } from './protocol.ts';
import type { BridgeSession } from './session.ts';

export type BridgeStatus =
  | { state: 'off' }
  | { state: 'connecting' }
  | { state: 'connected'; version: string; clients: string[] }
  | { state: 'unavailable'; message: string };

export const bridgeStatusItem = storage.defineItem<BridgeStatus>('session:bridgeStatus', {
  fallback: { state: 'off' },
});

/** Chrome's errors, said in terms of what the user can do. */
export function explainDisconnect(error: string | undefined, extensionId: string): string {
  if (error?.includes('not found')) {
    return `The bridge isn't installed. Run "eves-bridge install --extension-id ${extensionId}", then restart the browser.`;
  }
  if (error?.includes('forbidden')) {
    return `The bridge is installed for a different extension id. Run "eves-bridge install --extension-id ${extensionId}" again.`;
  }
  return error ? `The bridge stopped. (${error})` : 'The bridge stopped.';
}

const FIRST_RETRY_MS = 2_000;
const MAX_RETRY_MS = 60_000;

export function startBridge(session: BridgeSession): void {
  let port: Browser.runtime.Port | undefined;
  let enabled = false;
  let retry: ReturnType<typeof setTimeout> | undefined;
  let delay = FIRST_RETRY_MS;

  const setStatus = (status: BridgeStatus) => {
    void bridgeStatusItem.setValue(status);
  };

  const connect = () => {
    setStatus({ state: 'connecting' });
    const current = browser.runtime.connectNative(HOST_NAME);
    port = current;
    let version = '';
    current.onMessage.addListener((message: unknown) => {
      const m = message as { type?: string; version?: string; message?: string; names?: string[] };
      if (m.type === 'ready') {
        delay = FIRST_RETRY_MS;
        version = m.version ?? '';
        setStatus({ state: 'connected', version, clients: [] });
        return;
      }
      if (m.type === 'busy') {
        setStatus({ state: 'unavailable', message: m.message ?? 'The bridge is busy.' });
        return;
      }
      if (m.type === 'clients') {
        setStatus({ state: 'connected', version, clients: m.names ?? [] });
        return;
      }
      if (!isBridgeRequest(message)) return;
      const request = message;
      const answer = (response: BridgeResponse) => {
        if (port === current) current.postMessage(response);
      };
      if (request.type === 'list') {
        void session.list().then(
          (tools) => {
            answer({ id: request.id, type: 'tools', tools });
          },
          (err: unknown) => {
            answer({ id: request.id, type: 'error', message: String(err) });
          },
        );
      } else {
        void session.call(request.name, request.args).then((result) => {
          answer({ id: request.id, type: 'result', ...result });
        });
      }
    });
    current.onDisconnect.addListener(() => {
      const error = browser.runtime.lastError?.message;
      if (port !== current) return;
      port = undefined;
      session.stop();
      if (!enabled) return;
      setStatus({ state: 'unavailable', message: explainDisconnect(error, browser.runtime.id) });
      retry = setTimeout(connect, delay);
      delay = Math.min(delay * 2, MAX_RETRY_MS);
    });
  };

  const apply = (settings: Settings) => {
    if (settings.bridgeEnabled && !enabled) {
      enabled = true;
      delay = FIRST_RETRY_MS;
      connect();
    } else if (!settings.bridgeEnabled && enabled) {
      enabled = false;
      clearTimeout(retry);
      const current = port;
      port = undefined;
      current?.disconnect();
      session.stop();
      setStatus({ state: 'off' });
    }
  };
  void loadSettings().then(apply);
  watchSettings(apply);
}

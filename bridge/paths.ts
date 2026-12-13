// Where the bridge keeps its files, and where browsers look for native
// messaging hosts.
import { createHash } from 'node:crypto';
import { homedir } from 'node:os';
import { join } from 'node:path';

/** The bridge folder: the socket, the token, the launcher and the manifest. */
export function bridgeDir(env: NodeJS.ProcessEnv = process.env): string {
  return env.EVES_BRIDGE_DIR ?? join(homedir(), '.eves');
}

export function socketPath(dir: string, platform: NodeJS.Platform = process.platform): string {
  if (platform === 'win32') {
    const id = createHash('sha256').update(dir).digest('hex').slice(0, 16);
    return `\\\\.\\pipe\\eves-bridge-${id}`;
  }
  return join(dir, 'bridge.sock');
}

export const tokenPath = (dir: string) => join(dir, 'token');

export type BrowserName = 'chrome' | 'chromium' | 'brave' | 'edge';
export const BROWSERS: BrowserName[] = ['chrome', 'chromium', 'brave', 'edge'];

/** Per-user manifest folders on macOS and Linux. */
export function manifestDir(
  browser: BrowserName,
  platform: NodeJS.Platform = process.platform,
  home = homedir(),
): string {
  if (platform === 'darwin') {
    const base = join(home, 'Library', 'Application Support');
    const sub = {
      chrome: ['Google', 'Chrome'],
      chromium: ['Chromium'],
      brave: ['BraveSoftware', 'Brave-Browser'],
      edge: ['Microsoft Edge'],
    }[browser];
    return join(base, ...sub, 'NativeMessagingHosts');
  }
  const sub = {
    chrome: ['google-chrome'],
    chromium: ['chromium'],
    brave: ['BraveSoftware', 'Brave-Browser'],
    edge: ['microsoft-edge'],
  }[browser];
  return join(home, '.config', ...sub, 'NativeMessagingHosts');
}

/** Per-user registry keys on Windows (the default value is the manifest path). */
export function registryKey(browser: BrowserName, host: string): string {
  const vendor = {
    chrome: 'Google\\Chrome',
    chromium: 'Chromium',
    brave: 'BraveSoftware\\Brave-Browser',
    edge: 'Microsoft\\Edge',
  }[browser];
  return `HKCU\\Software\\${vendor}\\NativeMessagingHosts\\${host}`;
}

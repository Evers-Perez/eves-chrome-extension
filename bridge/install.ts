// Registers the native messaging host with the browsers: a launcher script
// that runs this program's `host` command with the current Node, and a
// manifest that names the launcher and the Eves extension ids allowed to
// start it. Also creates the bridge folder and its token.
import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { chmodSync, existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { HOST_NAME } from '../src/bridge/protocol.ts';
import { manifestDir, registryKey, tokenPath, type BrowserName } from './paths.ts';

export const EXTENSION_ID = /^[a-p]{32}$/;
/** Eves's id in the Chrome Web Store, the default when no id is given. */
export const STORE_EXTENSION_ID = 'cgabbkmblnfjjbepnljlkcmhenljcgpe';

export interface InstallOptions {
  /** Empty means the Chrome Web Store build. */
  extensionIds: string[];
  /** The bridge folder. */
  dir: string;
  browsers: BrowserName[];
  /** A browser profile folder (--user-data-dir); its manifest goes inside it. */
  userDataDir?: string;
  nodePath: string;
  /** The file to run with `host` (this program). */
  scriptPath: string;
  platform?: NodeJS.Platform;
  home?: string;
  /** Keep EVES_BRIDGE_DIR in the launcher when the folder is not the default. */
  customDir?: boolean;
}

export function hostManifest(launcher: string, extensionIds: string[]) {
  return {
    name: HOST_NAME,
    description: 'Eves MCP bridge',
    path: launcher,
    type: 'stdio',
    allowed_origins: extensionIds.map((id) => `chrome-extension://${id}/`),
  };
}

const shQuote = (s: string) => `'${s.replace(/'/g, `'\\''`)}'`;

export function launcherScript(
  platform: NodeJS.Platform,
  nodePath: string,
  scriptPath: string,
  dir?: string,
): string {
  if (platform === 'win32') {
    return [
      '@echo off',
      ...(dir ? [`set "EVES_BRIDGE_DIR=${dir}"`] : []),
      `"${nodePath}" "${scriptPath}" host %*`,
      '',
    ].join('\r\n');
  }
  return [
    '#!/bin/sh',
    ...(dir ? [`EVES_BRIDGE_DIR=${shQuote(dir)}`, 'export EVES_BRIDGE_DIR'] : []),
    `exec ${shQuote(nodePath)} ${shQuote(scriptPath)} host "$@"`,
    '',
  ].join('\n');
}

function ensureToken(dir: string): void {
  const path = tokenPath(dir);
  if (!existsSync(path)) writeFileSync(path, randomBytes(32).toString('hex'), { mode: 0o600 });
  chmodSync(path, 0o600);
}

/** Folders whose browser is installed (its config folder exists). */
export function installedBrowsers(
  browsers: BrowserName[],
  platform: NodeJS.Platform = process.platform,
  home?: string,
): BrowserName[] {
  if (platform === 'win32') return browsers;
  return browsers.filter((b) => existsSync(dirname(manifestDir(b, platform, home))));
}

/** Installs the host; returns where its manifest was registered. */
export function install(options: InstallOptions): string[] {
  const platform = options.platform ?? process.platform;
  const extensionIds =
    options.extensionIds.length > 0 ? options.extensionIds : [STORE_EXTENSION_ID];
  for (const id of extensionIds) {
    if (!EXTENSION_ID.test(id)) throw new Error(`"${id}" is not an extension id.`);
  }

  mkdirSync(options.dir, { recursive: true, mode: 0o700 });
  if (platform !== 'win32') chmodSync(options.dir, 0o700);
  ensureToken(options.dir);

  const launcher = join(
    options.dir,
    platform === 'win32' ? 'eves-bridge-host.bat' : 'eves-bridge-host',
  );
  writeFileSync(
    launcher,
    launcherScript(
      platform,
      options.nodePath,
      options.scriptPath,
      options.customDir ? options.dir : undefined,
    ),
    { mode: 0o755 },
  );
  const manifest = `${JSON.stringify(hostManifest(launcher, extensionIds), null, 2)}\n`;

  const written: string[] = [];
  if (options.userDataDir) {
    const folder = join(options.userDataDir, 'NativeMessagingHosts');
    mkdirSync(folder, { recursive: true });
    const path = join(folder, `${HOST_NAME}.json`);
    writeFileSync(path, manifest);
    return [path];
  }
  if (platform === 'win32') {
    const path = join(options.dir, `${HOST_NAME}.json`);
    writeFileSync(path, manifest);
    for (const browser of options.browsers) {
      const key = registryKey(browser, HOST_NAME);
      execFileSync('reg', ['add', key, '/ve', '/t', 'REG_SZ', '/d', path, '/f'], {
        stdio: 'ignore',
      });
      written.push(key);
    }
    return written;
  }
  for (const browser of options.browsers) {
    const folder = manifestDir(browser, platform, options.home);
    mkdirSync(folder, { recursive: true });
    const path = join(folder, `${HOST_NAME}.json`);
    writeFileSync(path, manifest);
    written.push(path);
  }
  return written;
}

/** Removes the manifests and registry keys (the bridge folder stays). */
export function uninstall(options: {
  browsers: BrowserName[];
  userDataDir?: string;
  platform?: NodeJS.Platform;
  home?: string;
}): string[] {
  const platform = options.platform ?? process.platform;
  const removed: string[] = [];
  const remove = (path: string) => {
    if (existsSync(path)) {
      rmSync(path);
      removed.push(path);
    }
  };
  if (options.userDataDir) {
    remove(join(options.userDataDir, 'NativeMessagingHosts', `${HOST_NAME}.json`));
    return removed;
  }
  for (const browser of options.browsers) {
    if (platform === 'win32') {
      const key = registryKey(browser, HOST_NAME);
      try {
        execFileSync('reg', ['delete', key, '/f'], { stdio: 'ignore' });
        removed.push(key);
      } catch {
        // Not registered.
      }
    } else {
      remove(join(manifestDir(browser, platform, options.home), `${HOST_NAME}.json`));
    }
  }
  return removed;
}

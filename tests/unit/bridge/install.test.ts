import { mkdtempSync, readFileSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  hostManifest,
  install,
  launcherScript,
  STORE_EXTENSION_ID,
  uninstall,
} from '../../../bridge/install.ts';
import { manifestDir, registryKey, socketPath } from '../../../bridge/paths.ts';

const ID = 'abcdefghijklmnopabcdefghijklmnop';

describe('install', () => {
  it('writes the launcher, token and manifest for each browser', () => {
    const home = mkdtempSync(join(tmpdir(), 'eves-home-'));
    const dir = join(home, '.eves');
    const written = install({
      extensionIds: [ID],
      dir,
      browsers: ['chrome', 'brave'],
      nodePath: '/usr/bin/node',
      scriptPath: "/opt/eves's bridge/cli.mjs",
      platform: 'linux',
      home,
    });
    expect(written).toEqual([
      join(home, '.config/google-chrome/NativeMessagingHosts/com.eves.bridge.json'),
      join(home, '.config/BraveSoftware/Brave-Browser/NativeMessagingHosts/com.eves.bridge.json'),
    ]);
    const manifest = JSON.parse(readFileSync(written[0] ?? '', 'utf8')) as unknown;
    expect(manifest).toEqual({
      name: 'com.eves.bridge',
      description: 'Eves MCP bridge',
      path: join(dir, 'eves-bridge-host'),
      type: 'stdio',
      allowed_origins: [`chrome-extension://${ID}/`],
    });
    expect(readFileSync(join(dir, 'eves-bridge-host'), 'utf8')).toBe(
      "#!/bin/sh\nexec '/usr/bin/node' '/opt/eves'\\''s bridge/cli.mjs' host \"$@\"\n",
    );
    expect(statSync(join(dir, 'eves-bridge-host')).mode & 0o777).toBe(0o755);
    expect(statSync(join(dir, 'token')).mode & 0o777).toBe(0o600);
    expect(readFileSync(join(dir, 'token'), 'utf8')).toMatch(/^[0-9a-f]{64}$/);

    // Installing again keeps the token.
    const token = readFileSync(join(dir, 'token'), 'utf8');
    install({
      extensionIds: [ID],
      dir,
      browsers: ['chrome'],
      nodePath: '/usr/bin/node',
      scriptPath: '/x.mjs',
      platform: 'linux',
      home,
    });
    expect(readFileSync(join(dir, 'token'), 'utf8')).toBe(token);

    expect(uninstall({ browsers: ['chrome', 'brave', 'edge'], platform: 'linux', home })).toEqual(
      written,
    );
  });

  it('puts the manifest inside a browser profile folder when given one', () => {
    const root = mkdtempSync(join(tmpdir(), 'eves-profile-'));
    const written = install({
      extensionIds: [ID],
      dir: join(root, 'bridge'),
      browsers: ['chrome'],
      userDataDir: join(root, 'profile'),
      nodePath: 'node',
      scriptPath: 'cli.mjs',
      platform: 'darwin',
      customDir: true,
    });
    expect(written).toEqual([join(root, 'profile/NativeMessagingHosts/com.eves.bridge.json')]);
    expect(readFileSync(join(root, 'bridge', 'eves-bridge-host'), 'utf8')).toContain(
      `EVES_BRIDGE_DIR='${join(root, 'bridge')}'`,
    );
  });

  it('allows the Chrome Web Store build when no id is given', () => {
    const root = mkdtempSync(join(tmpdir(), 'eves-store-'));
    const [written] = install({
      extensionIds: [],
      dir: join(root, 'bridge'),
      browsers: ['chrome'],
      userDataDir: join(root, 'profile'),
      nodePath: 'node',
      scriptPath: 'cli.mjs',
      platform: 'darwin',
    });
    const manifest = JSON.parse(readFileSync(written ?? '', 'utf8')) as {
      allowed_origins: string[];
    };
    expect(manifest.allowed_origins).toEqual([`chrome-extension://${STORE_EXTENSION_ID}/`]);
  });

  it('refuses something that is not an extension id', () => {
    expect(() =>
      install({
        extensionIds: ['not-an-id'],
        dir: mkdtempSync(join(tmpdir(), 'eves-')),
        browsers: ['chrome'],
        nodePath: 'node',
        scriptPath: 'cli.mjs',
      }),
    ).toThrow(/not an extension id/);
  });
});

describe('paths and scripts', () => {
  it('knows where each browser looks', () => {
    expect(manifestDir('edge', 'darwin', '/Users/a')).toBe(
      '/Users/a/Library/Application Support/Microsoft Edge/NativeMessagingHosts',
    );
    expect(registryKey('chrome', 'com.eves.bridge')).toBe(
      'HKCU\\Software\\Google\\Chrome\\NativeMessagingHosts\\com.eves.bridge',
    );
    expect(socketPath('/home/a/.eves', 'linux')).toBe('/home/a/.eves/bridge.sock');
    expect(socketPath('C:\\Users\\a\\.eves', 'win32')).toMatch(
      /^\\\\\.\\pipe\\eves-bridge-[0-9a-f]{16}$/,
    );
  });

  it('writes a Windows launcher', () => {
    expect(launcherScript('win32', 'C:\\node.exe', 'C:\\eves\\cli.mjs', 'C:\\b')).toBe(
      '@echo off\r\nset "EVES_BRIDGE_DIR=C:\\b"\r\n"C:\\node.exe" "C:\\eves\\cli.mjs" host %*\r\n',
    );
    expect(hostManifest('C:\\b\\host.bat', [ID]).allowed_origins).toEqual([
      `chrome-extension://${ID}/`,
    ]);
  });
});

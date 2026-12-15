#!/usr/bin/env node
// eves-bridge: lets MCP clients drive Chrome through the Eves extension.
//
//   eves-bridge install --extension-id <id>   register the host with your browsers
//   eves-bridge config                         print the MCP client configuration
//   eves-bridge status                         check the set-up
//   eves-bridge uninstall                      remove the registration
//   eves-bridge mcp                            the MCP server (run by MCP clients)
//   eves-bridge host                           the native host (run by the browser)
import { existsSync } from 'node:fs';
import { createConnection } from 'node:net';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { runHost } from './host.ts';
import { install, installedBrowsers, uninstall } from './install.ts';
import { runMcp } from './mcp.ts';
import { BROWSERS, bridgeDir, socketPath, tokenPath, type BrowserName } from './paths.ts';
import pkg from '../package.json' with { type: 'json' };

const VERSION = pkg.version;

const USAGE = `eves-bridge ${pkg.version}: lets MCP clients drive the browser through Eves.

  install [--extension-id <id>] [--browser chrome|chromium|brave|edge] [--user-data-dir <dir>]
            register the bridge with your browsers (the id defaults to
            Eves from the Chrome Web Store; give it for an unpacked build)
  config    print the entry for your MCP client
  status    check that Eves is connected
  uninstall remove the registration
  mcp       the MCP server (your MCP client runs this)
  host      the native host (the browser runs this)`;
const script = fileURLToPath(import.meta.url);

function browsersFrom(values: string[] | undefined): BrowserName[] {
  if (!values || values.length === 0) return installedBrowsers(BROWSERS);
  for (const value of values) {
    if (!BROWSERS.includes(value as BrowserName)) {
      throw new Error(`Unknown browser "${value}". Use one of: ${BROWSERS.join(', ')}.`);
    }
  }
  return values as BrowserName[];
}

function mcpConfig(): string {
  return JSON.stringify(
    { mcpServers: { eves: { command: process.execPath, args: [script, 'mcp'] } } },
    null,
    2,
  );
}

async function socketAnswers(path: string): Promise<boolean> {
  return new Promise((resolve) => {
    const probe = createConnection(path);
    probe.once('connect', () => {
      probe.destroy();
      resolve(true);
    });
    probe.once('error', () => {
      resolve(false);
    });
  });
}

async function main(argv: string[]): Promise<number> {
  const [command, ...rest] = argv;
  const { values } = parseArgs({
    args: rest,
    allowPositionals: true,
    strict: false,
    options: {
      'extension-id': { type: 'string', multiple: true },
      browser: { type: 'string', multiple: true },
      'user-data-dir': { type: 'string' },
    },
  });
  const dir = bridgeDir();
  const userDataDir =
    typeof values['user-data-dir'] === 'string' ? values['user-data-dir'] : undefined;
  const asList = (v: unknown) =>
    Array.isArray(v) ? v.filter((x) => typeof x === 'string') : undefined;

  switch (command) {
    case 'host':
      // Chrome passes the caller's origin (and on Windows a window handle).
      await runHost({ dir, input: process.stdin, output: process.stdout, version: VERSION });
      return 0;
    case 'mcp':
      await runMcp({ dir, version: VERSION });
      return 0;
    case 'install': {
      const written = install({
        extensionIds: asList(values['extension-id']) ?? [],
        dir,
        browsers: browsersFrom(asList(values.browser)),
        ...(userDataDir ? { userDataDir } : {}),
        nodePath: process.execPath,
        scriptPath: script,
        customDir: process.env.EVES_BRIDGE_DIR !== undefined,
      });
      if (written.length === 0) {
        console.error('No supported browser found. Name one with --browser chrome.');
        return 1;
      }
      console.log(`Registered the Eves bridge for:\n  ${written.join('\n  ')}`);
      console.log(
        "\nRestart the browser, then turn on the bridge in Eves's settings.\nAdd this to your MCP client:\n",
      );
      console.log(mcpConfig());
      return 0;
    }
    case 'uninstall': {
      const removed = uninstall({
        browsers: browsersFrom(asList(values.browser)),
        ...(userDataDir ? { userDataDir } : {}),
      });
      console.log(removed.length ? `Removed:\n  ${removed.join('\n  ')}` : 'Nothing to remove.');
      return 0;
    }
    case 'config':
      console.log(mcpConfig());
      return 0;
    case 'status': {
      const path = socketPath(dir);
      console.log(`Bridge folder: ${dir}`);
      console.log(`Token: ${existsSync(tokenPath(dir)) ? 'present' : 'missing (run install)'}`);
      const live = await socketAnswers(path);
      console.log(
        live
          ? 'Eves: connected (the browser is running with the bridge on)'
          : "Eves: not connected (open the browser and turn on the bridge in Eves's settings)",
      );
      return live ? 0 : 1;
    }
    case '--version':
    case 'version':
      console.log(VERSION);
      return 0;
    default:
      console.log(USAGE);
      return command ? 1 : 0;
  }
}

main(process.argv.slice(2)).then(
  (code) => {
    process.exitCode = code;
  },
  (err: unknown) => {
    console.error(err instanceof Error ? err.message : String(err));
    process.exitCode = 1;
  },
);

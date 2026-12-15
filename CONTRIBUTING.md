# Contributing

Thanks for helping. This guide covers setup, how the code is organized and
the commit rules, which are enforced.

## Setup

You need Node 22.12 or newer and Chrome 120 or newer.

```shell
npm install
npm run dev        # builds into .output/chrome-mv3 and reloads on change
```

`npm run dev` opens a Chrome profile with the extension loaded. To load it in
your own profile instead, run `npm run build`, open `chrome://extensions`,
turn on Developer mode, choose **Load unpacked** and pick `.output/chrome-mv3`.

For a server to talk to, run [Ollama](https://ollama.com) at
`http://localhost:11434` or any other OpenAI-compatible server.

Keep your own server address and key out of the repository. If a script needs
them, put them in `.env.local`, which git ignores.

## Checks

| Command             | What it does                                                                       |
| ------------------- | ---------------------------------------------------------------------------------- |
| `npm run lint`      | ESLint with type-aware rules                                                       |
| `npm run format`    | Prettier, writing changes                                                          |
| `npm run typecheck` | TypeScript, no emit                                                                |
| `npm test`          | Unit tests (Vitest)                                                                |
| `npm run test:e2e`  | Builds, then runs the extension in Chromium (Playwright) against a mock LLM server |
| `npm run secrets`   | Scans the tree for keys and tokens                                                 |

A pre-commit hook runs ESLint, Prettier and the secret scan on staged files.
CI runs all of the above on every pull request.

## Layout

```
src/
  entrypoints/   background, sidepanel, options, content
  providers/     LLM clients (OpenAI-compatible first, Ollama extras)
  agent/         loop, prompts, context budget, tool-call parsing
  tools/         one file per browser tool: schema + executor
  browser/       debugger sessions, tab group, page scripts
  permissions/   site policies, approvals, risk rules
  storage/       typed settings and history
tests/
  unit/          Vitest
  e2e/           Playwright, with the extension loaded
  mock-llm/      scripted OpenAI-compatible server used by both
docs/            roadmap, architecture, server setup guides, decisions
```

## Commits

Commits follow [Conventional Commits](https://www.conventionalcommits.org).
A `commit-msg` hook checks every message with commitlint, and CI checks each
commit in a pull request and the pull request title.

```
<type>(<scope>): <summary in the imperative, lower case>
```

**Types:** `feat`, `fix`, `docs`, `test`, `refactor`, `perf`, `build`, `ci`,
`chore`, `revert`.

**Scopes** (optional, but must come from this list):

| Scope         | Covers                                     |
| ------------- | ------------------------------------------ |
| `panel`       | The side panel UI                          |
| `options`     | The settings page                          |
| `background`  | The service worker                         |
| `content`     | Content scripts and the on-page indicator  |
| `agent`       | Agent loop, prompts, context budget        |
| `tools`       | Browser tools the agent can call           |
| `providers`   | LLM server clients                         |
| `permissions` | Site policies, approvals, risk rules       |
| `storage`     | Settings and history persistence           |
| `mcp`         | The MCP server and native messaging bridge |
| `deps`        | Dependency updates                         |
| `release`     | Release tooling                            |

**Granularity:** one feature or fix per commit, with its tests in the same
commit. Use a branch per issue (`feat/...`, `fix/...`) and open a pull request
into `develop`. Pull requests into `develop` are squash merged once CI passes.

**Branches:** `develop` collects finished work; `main` holds what has been
released or is about to be. Only the maintainer merges into `main`, with a
pull request from `develop` titled `chore: merge develop into main` and
merged with a merge commit (not squashed), so every commit from `develop`
reaches `main` and the changelog. Issues close when their commit reaches
`main`.

## Pull requests

`develop` and `main` are protected. Every change lands through a pull request
that:

- passes the commit message, lint/test/build and end-to-end checks,
- has no unresolved review conversations, and
- is squash-merged into `develop`, so its title (a Conventional Commit)
  becomes the commit on `develop`.

Force pushes to `develop` and `main` and deleting them are blocked, and
release tags cannot be moved or deleted. Workflow runs for first-time and
outside contributors wait for a maintainer's approval.

Please follow the [code of conduct](CODE_OF_CONDUCT.md).

## Releases

Releases are automatic: release-please reads the commit history of `main`,
opens a release pull request with the version bump and changelog, and
attaches the built zip to the GitHub release when that pull request is
merged. `feat` commits bump the minor version and `fix` commits the patch
version (before 1.0, a breaking change bumps the minor version).

## Clean-room rule

This is an independent implementation. Do not copy code, prompts, names or
artwork from proprietary browser extensions, including the ones this project
is comparable to.

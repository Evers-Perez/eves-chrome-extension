# Roadmap

An open-source Chrome extension that does for local AI what Claude in Chrome
does for Claude: a side-panel browser agent pointed at your own model server.
Part of the Eves tooling family. MIT licensed.

Eight phases, from repository setup to a 1.0 that matches the tools, side
panel, permissions and workflows of commercial browser agents, talking to any
OpenAI-compatible local server.

Matching the features is achievable; matching the reliability is not
guaranteed. A 27B local model is weaker than the large hosted models at
multi-step browsing, especially clicking from screenshots. So the model acts
on labelled page elements first and screenshots second, and a measured task
set is built from Phase 2 onward.

## Decisions

- **Name:** `eves-chrome-extension` (repository and package); the manifest
  and the Chrome Web Store show "Eves".
- **License:** MIT.
- **Stack:** WXT + React + TypeScript (over plain JS + esbuild): types and hot
  reload pay off at this size.

## What a typical self-hosted server means for the design

The design assumes a single-GPU server running Ollama, possibly behind a
reverse proxy that requires an API key.

- **API:** the extension targets `/v1/chat/completions` first. That covers
  Ollama, LM Studio, llama.cpp and vLLM.
- **403 from Ollama:** confirmed in Phase 1. Ollama rejects requests carrying
  a `chrome-extension://` origin unless `OLLAMA_ORIGINS` allows it, and a
  reverse proxy usually forwards that header unchanged. The extension removes
  the `Origin` header from its own requests to the configured server (with
  `declarativeNetRequest`), so no server change is needed.
- **Chrome's local-network prompt:** with host permission for all sites, the
  extension reached a LAN server from Chromium 160 without a prompt (checked
  in Phase 1 with the live test).
- **Models without image input:** the extension detects what each model
  supports and works text-only through element labels.
- **One request at a time, and generation continues after a disconnect:**
  every step gets a token cap, and the Stop button cannot free the GPU
  mid-answer.
- **Thinking on by default:** agent steps default to low reasoning effort,
  adjustable in settings.
- **64K context:** page dumps and screenshots are budgeted, and old
  screenshots are dropped.

## Stack and layout

Manifest V3, TypeScript, WXT 0.21 with React for the side panel and options
page, npm, Node 22+.

```
src/
  entrypoints/   background, sidepanel, options, content
  providers/     LLM clients (OpenAI-compatible first, Ollama extras)
  agent/         loop, prompts, context budget, tool-call parsing
  tools/         one file per browser tool: schema + executor
  browser/       debugger sessions, tab group, page scripts
  permissions/   site policies, approvals, risk rules
  storage/       typed settings and history
tests/           unit, e2e (Playwright + mock LLM server), live evals
docs/            roadmap, architecture, server setup guides, decisions
```

- **Agent loop:** runs in the background service worker and saves state after
  every step, so a run survives the panel closing. Scheduled tasks need that.
- **Page control:** Chrome's debugger API gives real input events,
  screenshots, console and network. Chrome shows a "started debugging this
  browser" bar while it is attached, and that cannot be hidden.

## Phases

| #                      | Version | Ships                                                                                                                                                                                                   |
| ---------------------- | ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 0 Foundation           | none    | Repo, tooling, commitlint, CI, docs skeleton                                                                                                                                                            |
| 1 Connect and chat     | 0.1.0   | Server settings (URL, key, model list, test button), streaming side-panel chat, thinking display, "ask about this page"                                                                                 |
| 2 See the browser      | 0.2.0   | Agent loop with read-only tools: read page with element labels, page text, find, screenshot and zoom, navigate, tabs in an agent tab group; context budgeting; fallback for models without tool calling |
| 3 Act, with permission | 0.3.0   | Per-site allow/ask/block, approval prompts, plan approval, click/type/key/scroll/hover/drag, form input, on-page indicator, confirmations for risky actions, default blocklist                          |
| 4 Remaining tools      | 0.4.0   | Run JavaScript, read console and network, resize window, file and image upload, GIF recording, batched actions                                                                                          |
| 5 Workflows            | 0.5.0   | Saved shortcuts, scheduled tasks, record-a-workflow, multi-tab background runs, notifications, history                                                                                                  |
| 6 Release              | 1.0.0   | Model compatibility table from the task set, onboarding, setup guides, privacy policy, optional Chrome Web Store listing                                                                                |
| 7 Bridge               | 1.x     | MCP server and native messaging host so other local agents can drive Chrome through the extension                                                                                                       |

- **Tracking:** each phase is a GitHub milestone, each item is an issue, and a
  phase ends with a tagged release.
- **Phase 3 ordering:** the permission checks land before the action tools, so
  no version exists where the model can click ungated.
- **Distribution:** "Load unpacked" from a GitHub Release zip. The Web Store
  listing text and screenshots are ready (`docs/store/`); the debugger and
  all-sites permissions mean a slower review. Once the store item exists, each
  release is submitted to it automatically
  ([publishing.md](store/publishing.md)).

## Commit rules

See [CONTRIBUTING.md](../CONTRIBUTING.md#commits). In short: Conventional
Commits checked by commitlint in a `commit-msg` hook and in CI, an enforced
scope list, one feature or fix per commit with its tests, a branch and pull
request per issue, and release-please for versions, changelog and the release
zip.

## Public-repository guardrails

- **Clean-room build:** no code, name, logo or prompts from proprietary
  browser extensions. The README can say what the project is comparable to.
- **No private infrastructure details:** docs default to
  `http://localhost:11434`; a developer's own server URL and key live in a
  gitignored `.env.local`.
- **Identity:** commits use the GitHub noreply address.

## Sources

- Page Assist, connection issues: https://www.mintlify.com/n4ze3m/page-assist/troubleshooting/connection-issues
- Ollama CORS notes: https://objectgraph.com/blog/ollama-cors/
- Chrome, Local Network Access: https://developer.chrome.com/blog/local-network-access
- chromium-extensions thread on local network restrictions: https://groups.google.com/a/chromium.org/g/chromium-extensions/c/pUDh8RiTjJk
- Get started with Claude in Chrome: https://support.claude.com/en/articles/12012173-get-started-with-claude-in-chrome
- Claude in Chrome: https://claude.com/chrome

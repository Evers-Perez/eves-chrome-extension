# Architecture

This page grows with each phase. For now it records the shape the code is
meant to take.

## Processes

| Piece                                        | Runs in        | Job                                                                                                   |
| -------------------------------------------- | -------------- | ----------------------------------------------------------------------------------------------------- |
| Background (`src/entrypoints/background.ts`) | Service worker | Owns the agent loop, talks to the LLM server, attaches the debugger, saves run state after every step |
| Side panel (`src/entrypoints/sidepanel/`)    | Extension page | Chat UI; sends requests to the background and renders streamed events                                 |
| Options (`src/entrypoints/options/`)         | Extension page | Server and model settings, site permissions                                                           |
| Content scripts (`src/entrypoints/content/`) | Web pages      | Page reading helpers and the on-page indicator                                                        |

The agent loop lives in the service worker, not the panel, so a run continues
when the panel is closed, and scheduled tasks can start without it.

## Talking to the server

`src/providers/` holds the LLM clients. The OpenAI-compatible client
(`/v1/chat/completions`, streaming) is the default; Ollama-specific extras such
as capability detection use the native API when it is available.

## Chat (Phase 1)

```
side panel ──port "eves-chat"──▶ background ──fetch, SSE──▶ LLM server
   ▲   chat.start / chat.stop        │
   └──── chat.reasoning / chat.content / chat.done / chat.error
```

- The panel keeps the conversation (`src/agent/conversation.ts`) in
  `chrome.storage.session`, so it survives closing the panel but not the
  browser.
- The background accepts the port only from the extension's own pages, loads
  the settings, and streams the reply (`src/agent/chat.ts`). Closing the panel
  disconnects the port, which aborts the request.
- "Ask about this page" runs a small function in the active tab with
  `chrome.scripting` to collect its readable text, cut to the configured
  budget, and sends it inside `<page>` tags with the question.
- `src/browser/server-origin.ts` keeps one dynamic `declarativeNetRequest`
  rule that removes the `Origin` header from the extension's requests to the
  configured server (see [server setup](servers/README.md)).

## Browse mode (Phase 2)

```
panel ──agent.start──▶ background: agent-runner ──▶ agent/loop ──▶ LLM server
  ▲                        │                          │
  └── agent.step, chat.* ──┘ (to every open panel)    └──▶ tools/* ──▶ tabs
```

- **Runner** (`src/browser/agent-runner.ts`): picks the tab the user is on,
  puts it in a tab group named Eves, asks Ollama what the model supports
  (images, tools), and starts the loop. The run belongs to the background,
  not the panel: closing the panel does not stop it. The reply's state is
  saved to `chrome.storage.session` after every step, and a reopened panel
  asks for it with `agent.sync`.
- **Loop** (`src/agent/loop.ts`): one model call per step, with a token cap
  and low reasoning effort. Tool calls are run in order and their results
  sent back; screenshots go in a separate user message, since tool messages
  are text-only. The loop ends when the model answers without a tool call, or
  at the step limit.
- **Tools** (`src/tools/`): `read_page`, `find`, `get_page_text`,
  `screenshot`, `zoom`, `navigate`, `tabs_context`, `tabs_create`,
  `switch_tab`. Each file holds the JSON schema the model sees and the
  executor. Tools act only on the agent's tabs.
- **Page outline** (`src/browser/page-map.ts`): a function injected with
  `chrome.scripting` lists headings and interactive elements, each with a ref
  like `[e12]`. Refs are kept in the extension's isolated world (not in the
  DOM), so pages cannot read or forge them, and they stay stable while the
  page is loaded.
- **Screenshots** (`src/browser/capture.ts`): `tabs.captureVisibleTab`,
  scaled to 1024 px wide as JPEG. No debugger is attached in Phase 2.
- **Context budget** (`src/agent/budget.ts`): before each call, all but the
  newest screenshot are replaced with a note, then the oldest tool results
  are shortened until the estimate fits the budget.
- **Models without tool calling** (`src/agent/text-tools.ts`): tools are
  described in the system prompt and the model replies with
  `<tool_call>{...}</tool_call>`. The same parser catches tool calls a model
  writes as text while native calling is on, and the loop switches to text
  mode if the server rejects the `tools` field.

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

# eves-chrome-extension

A browser agent for local AI. It opens in Chrome's side panel, talks to an
LLM server you run yourself, and can read and (with your permission) act on
the pages you have open.

It is comparable to the browser extensions that commercial AI assistants ship,
but it points at your own OpenAI-compatible server instead: Ollama, LM Studio,
llama.cpp, vLLM or anything else that serves `/v1/chat/completions`.

Part of the Eves tooling family. MIT licensed.

> **Status:** early development. See the [roadmap](docs/ROADMAP.md) for what
> exists and what is planned.

## What it will do

- Chat with your local model in the side panel, with streaming and visible
  thinking.
- Ask about the page you are on.
- Run an agent that reads pages, finds elements, takes screenshots, navigates,
  and, once you allow it per site, clicks, types and fills forms.
- Save and schedule workflows.

## Requirements

- Chrome 120 or newer.
- An OpenAI-compatible LLM server. The default is Ollama at
  `http://localhost:11434`.

## License

[MIT](LICENSE)

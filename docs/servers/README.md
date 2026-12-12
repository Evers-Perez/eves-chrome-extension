# Server setup

The extension speaks the OpenAI chat completions API, so it works with any
server that offers `/v1/models` and `/v1/chat/completions`.

| Server           | Base URL                 |
| ---------------- | ------------------------ |
| Ollama           | `http://localhost:11434` |
| LM Studio        | `http://localhost:1234`  |
| llama.cpp server | `http://localhost:8080`  |
| vLLM             | `http://localhost:8000`  |

Enter the base URL in the settings, with or without `/v1`, add an API key if
your server or the proxy in front of it needs one, and press **Test
connection**.

## Ollama and the Origin header

Ollama refuses requests whose `Origin` header it does not recognise, and a
`chrome-extension://` origin is not on its default list, so requests from an
extension get **403 Forbidden**. A reverse proxy in front of Ollama usually
passes the header through, with the same result.

You do not need to change `OLLAMA_ORIGINS`: the extension removes the `Origin`
header from its own requests to the server you configured, using a
`declarativeNetRequest` rule. The rule is limited to that server's URL and to
requests the extension starts, so web pages calling your server still send
their origin and Ollama can still refuse them.

## Model names

Ollama lists models with their tag, for example `llama3.2:latest`. Pick the
model from the list after testing the connection rather than typing it.

## Thinking

Reasoning models stream their thinking separately from the answer. The
extension reads it from `reasoning_content` (llama.cpp, vLLM), `reasoning`
(Ollama) or `<think>` tags inside the answer, and shows it above the reply.

The **Reasoning effort** setting is sent as `reasoning_effort`. "Server's
default" sends nothing. Not every model accepts every level.

## One request at a time

Most single-GPU servers run one request at a time, and keep generating after
the client disconnects. Stopping a reply in the panel frees the panel, not the
GPU: the server continues until the reply ends or hits **Maximum tokens per
reply**. Keep that cap modest.

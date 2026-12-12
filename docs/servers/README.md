# Server setup

Eves speaks the OpenAI chat completions API, so it works with any server that
offers `/v1/models` and `/v1/chat/completions`. On first install, the welcome
page looks for servers at the usual addresses below; you can also enter any
address in the settings.

| Server           | Base URL                 | Guide                        |
| ---------------- | ------------------------ | ---------------------------- |
| Ollama           | `http://localhost:11434` | [Ollama](ollama.md)          |
| LM Studio        | `http://localhost:1234`  | [LM Studio](lm-studio.md)    |
| llama.cpp server | `http://localhost:8080`  | [llama.cpp](llama-cpp.md)    |
| vLLM             | `http://localhost:8000`  | [vLLM](vllm.md)              |
| Jan              | `http://localhost:1337`  | Turn on its local API server |

Enter the base URL with or without `/v1`, add an API key if your server or the
proxy in front of it needs one, and press **Test connection**. Then pick a
model from the list.

## What a model needs

- **Tool calling** for browse mode. Without it, Eves describes the tools in
  the prompt instead, which works less reliably. Chat works with any model.
- **Context:** at least 32K tokens, ideally 64K. Pages and screenshots are
  large, and many servers default to a few thousand tokens, which makes the
  model forget the task halfway. Each guide shows where to set it.
- **Images** (optional): models that accept images can use screenshots;
  others read pages as text, which covers most tasks.

See the [compatibility table](../compatibility.md) for models that were tested.

## A server on another computer

Point Eves at the other computer's address, for example
`http://192.0.2.10:11434`. Most servers listen only on `localhost` by default;
each guide says how to change that. A server reachable from a network should
sit behind a proxy that requires an API key, because anyone who can reach it
can use it.

## Thinking

Reasoning models stream their thinking separately from the answer. Eves reads
it from `reasoning_content` (llama.cpp, vLLM), `reasoning` (Ollama) or
`<think>` tags inside the answer, and shows it above the reply.

The **Reasoning effort** setting is sent as `reasoning_effort`. "Server's
default" sends nothing. Not every model accepts every level. For browsing,
"low" is usually enough and much faster.

## One request at a time

Most single-GPU servers run one request at a time, and keep generating after
the client disconnects. Stopping a reply in the panel frees the panel, not the
GPU: the server continues until the reply ends or hits **Maximum tokens per
reply**. Keep that cap modest. Scheduled shortcuts share the server with you,
so avoid scheduling them when you use it most.

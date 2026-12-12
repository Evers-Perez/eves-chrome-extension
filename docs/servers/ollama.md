# Ollama

1. Install Ollama from [ollama.com](https://ollama.com). The desktop app
   starts the server for you; on Linux, `ollama serve` (or the systemd
   service) does.
2. Download a model with tool calling, for example a recent Qwen or Gemma:
   `ollama pull <model>`.
3. In Eves, use `http://localhost:11434` and press **Test connection**.

## Context length

Ollama's default context is small for browsing. Raise it for every model with
an environment variable on the server, then restart it:

```sh
OLLAMA_CONTEXT_LENGTH=65536 ollama serve
```

Or for one model, in a Modelfile: `PARAMETER num_ctx 65536`, then
`ollama create <name> -f Modelfile`. More context uses more memory; if the
model no longer fits on the GPU, use 32768.

## Keep the model loaded

Ollama unloads a model after five minutes idle, and loading it again can take
many seconds. `OLLAMA_KEEP_ALIVE=1h` (or `-1` for always) keeps it ready,
which helps scheduled shortcuts.

## The 403 Forbidden error

Ollama refuses requests whose `Origin` header it does not recognise, and a
`chrome-extension://` origin is not on its default list. You do not need to
change `OLLAMA_ORIGINS`: Eves removes the `Origin` header from its own
requests to the server you configured, with a `declarativeNetRequest` rule.
The rule covers only that server's URL and requests Eves starts, so web pages
calling your server still send their origin and Ollama can still refuse them.

If you still get 403, a proxy in front of Ollama may be checking something
else; test with `curl http://localhost:11434/v1/models` on the server.

## From another computer

Ollama listens on `localhost` only. `OLLAMA_HOST=0.0.0.0:11434` makes it
listen on the network. Ollama has no API keys, so anyone on that network can
use it: keep it on a network you trust, or put a proxy with a key in front.

## Model names

Ollama lists models with their tag, for example `qwen3:latest`. Pick the model
from the list after testing the connection rather than typing it.

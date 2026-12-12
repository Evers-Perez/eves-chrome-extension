# llama.cpp server

Run `llama-server` with the model, a context size, and `--jinja` (it uses the
model's own chat template, which tool calling needs):

```sh
llama-server -m model.gguf --jinja -c 65536 --port 8080
```

Or let it download a model from Hugging Face: `llama-server -hf <repo> --jinja
-c 65536`.

In Eves, use `http://localhost:8080` and press **Test connection**.

- **Images:** add the model's projector with `--mmproj mmproj.gguf` (models
  downloaded with `-hf` get it automatically).
- **Thinking:** llama.cpp returns reasoning in `reasoning_content`, which Eves
  shows above the reply.
- **API key:** `--api-key <key>` makes the server require one; enter the same
  key in Eves.
- **From another computer:** add `--host 0.0.0.0`, and set an API key.

The server handles one request at a time per slot; `--parallel` adds slots
but splits the context between them.

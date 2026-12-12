# vLLM

vLLM suits a dedicated GPU server. Tool calling must be turned on, with the
parser that matches the model family (see vLLM's tool calling docs):

```sh
vllm serve <model> \
  --max-model-len 65536 \
  --enable-auto-tool-choice --tool-call-parser hermes
```

In Eves, use `http://<server>:8000` and press **Test connection**.

- **Thinking:** add `--reasoning-parser <name>` for reasoning models; vLLM
  then returns reasoning in `reasoning_content`, which Eves shows above the
  reply.
- **API key:** `--api-key <key>`; enter the same key in Eves.
- **Images:** vision models accept screenshots with no extra flags.

# Model compatibility

How well local models do on the browsing task set in
[`tests/live/tasks.spec.ts`](../tests/live/tasks.spec.ts): six tasks on a small
fixture shop, from reading a table to filling and sending a form and debugging
a broken page. Each task starts in browse mode with the site allowed, so only
risky actions ask (the harness approves them). A task passes when the answer is
right and, where it matters, the page ended up in the right state.

One run per model; treat small differences as noise. "Images" is whether the
model accepts screenshots. The results below ran on a single 20 GB GPU
(RX 7900 XT) with 64K context and reasoning effort "low"; seconds include
loading the model for the first task.

<!-- compat:start -->

| Model                       | Quantization | Server      | Images | Tasks passed | Median steps | Median seconds | Tested     |
| --------------------------- | ------------ | ----------- | ------ | ------------ | ------------ | -------------- | ---------- |
| Gemma 4 26B-A4B             | Q4_K_M       | Ollama 0.40 | yes    | 6/6          | 3            | 9              | 2026-12-12 |
| Qwen3.8 27B                 | Q4_K_M       | Ollama 0.40 | yes    | 6/6          | 3            | 12             | 2026-12-12 |
| Qwen3.8 27B Coder fine-tune | Q4_K_M       | Ollama 0.40 | no     | 6/6          | 3.5          | 13.5           | 2026-12-12 |

| Task                 | Gemma 4 26B-A4B | Qwen3.8 27B | Qwen3.8 27B Coder fine-tune |
| -------------------- | --------------- | ----------- | --------------------------- |
| read a table         | pass            | pass        | pass                        |
| count rows           | pass            | pass        | pass                        |
| navigate and read    | pass            | pass        | pass                        |
| find a contact       | pass            | pass        | pass                        |
| fill and send a form | pass            | pass        | pass                        |
| debug a broken page  | pass            | pass        | pass                        |

<!-- compat:end -->

## What helps

- **Tool calling.** Models with native tool calling do far better. Eves falls
  back to describing tools in the prompt for models without it, but expect
  more mistakes.
- **Context.** Pages and screenshots fill context quickly. Give the model at
  least 32K tokens, ideally 64K (see the [server guides](servers/README.md)).
- **Size.** Models from about 20B parameters handle multi-step tasks well.
  Small models are fine for chat and simple page questions.
- **Reasoning effort.** "Low" is usually enough for browsing and much faster.

## Add your results

1. Put your server in `.env.local` (see `playwright.live.config.ts`).
2. Run `npm run test:live -- tasks` with `EVES_MODEL` set to the server's model
   name and, to publish it, `EVES_MODEL_LABEL` (a public name), plus
   `EVES_MODEL_QUANT`, `EVES_SERVER_NAME` and `EVES_MODEL_VISION=yes|no`.
3. Run `npm run compat` and open a pull request with the updated table.

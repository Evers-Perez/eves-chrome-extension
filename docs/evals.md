# Browsing task results

`npm run test:live` runs a small set of browsing tasks against the server and
model in `.env.local` (see `playwright.live.config.ts`). Each task starts on a
local fixture site (`tests/live/sites/`) in browse mode, and passes when the
answer is right and, for navigation tasks, a tab ended on the right page.
Results are written to `live-results/<model>.json`, and `npm run compat`
turns them into the [compatibility table](compatibility.md).

The set is deliberately small for now. It grows with each phase, and Phase 6
turns it into the model compatibility table.

| Task                 | What it checks                                                                                        |
| -------------------- | ----------------------------------------------------------------------------------------------------- |
| read a table         | Reads a price from a product table                                                                    |
| count rows           | Counts table rows matching a condition                                                                |
| navigate and read    | Follows a link to another page and reads a fact                                                       |
| find a contact       | Finds the right page on its own and reads a phone number                                              |
| fill and send a form | Fills a contact form (text, select, checkbox) and sends it; the page must show exactly what was asked |
| debug a broken page  | Finds the failing request behind a broken button and its status (console and network tools)           |
| pick the right skill | Of three saved skills, loads only the one that fits ("house style") and follows it                    |
| leave skills alone   | With the same skills saved, answers a question none of them fits without loading any                  |

From Phase 3, the fixture site is set to "allow", so only risky actions ask.
The harness approves every prompt and counts them.

## 2026-12-12, Phase 2 (read-only tools)

One run per model on Ollama 0.40, a single RX 7900 XT, 64K context, reasoning
effort low, native tool calling.

| Model                               | Images | Passed | Steps (per task) | Seconds (per task) |
| ----------------------------------- | ------ | ------ | ---------------- | ------------------ |
| Gemma 4 26B-A4B, Q4_K_M             | yes    | 4/4    | 1, 1, 3, 3       | 3, 2, 4, 5         |
| Qwen3.8 27B, Q4_K_M                 | yes    | 4/4    | 2, 1, 3, 3       | 16, 3, 7, 7        |
| Qwen3.8 27B Coder fine-tune, Q4_K_M | no     | 4/4    | 1, 1, 3, 4       | 14, 3, 7, 10       |

The first task's time includes loading the model into VRAM. One run per model
is noise-prone; treat these as a smoke test, not a ranking.

## 2026-12-12, Phase 3 (actions)

Same server and settings. "Approvals" is the number of prompts; each run asked
once, before sending the form.

| Model                               | Passed | Steps (per task) | Seconds (per task) |
| ----------------------------------- | ------ | ---------------- | ------------------ |
| Gemma 4 26B-A4B, Q4_K_M             | 5/5    | 1, 1, 3, 3, 9    | 3, 3, 5, 5, 14     |
| Qwen3.8 27B, Q4_K_M                 | 5/5    | 2, 1, 3, 4, 9    | 18, 3, 7, 10, 22   |
| Qwen3.8 27B Coder fine-tune, Q4_K_M | 5/5    | 1, 1, 4, 4, 8    | 15, 4, 10, 11, 23  |

## 2026-12-12, Phase 4 (all tools)

Same server and settings, now with 24 tools offered. With `batch`, the form
task takes fewer steps than in Phase 3.

| Model                               | Passed | Steps (per task) | Seconds (per task)   |
| ----------------------------------- | ------ | ---------------- | -------------------- |
| Gemma 4 26B-A4B, Q4_K_M             | 6/6    | 2, 1, 3, 3, 5, 6 | 5, 3, 5, 5, 11, 13   |
| Qwen3.8 27B, Q4_K_M                 | 6/6    | 1, 1, 3, 4, 6, 7 | 8, 5, 8, 10, 25, 17  |
| Qwen3.8 27B Coder fine-tune, Q4_K_M | 6/6    | 1, 1, 3, 5, 5, 4 | 7, 3, 11, 12, 21, 21 |

## 2026-12-12, Phase 5 (workflows)

`tests/live/workflows.spec.ts` checks two workflows end to end, on all three
models above: a shortcut run unattended (it finds the support number from the
shop's home page and saves the answer to the history), and a recorded
workflow (the contact form, demonstrated once with real typing) replayed with
different values. All three models passed both, in 19 to 36 seconds each.

## 2026-12-12, Phase 6 (release)

All six tasks, run again for the [compatibility table](compatibility.md):
6/6 on all three models.

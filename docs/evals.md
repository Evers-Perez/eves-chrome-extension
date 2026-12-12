# Browsing task results

`npm run test:live` runs a small set of browsing tasks against the server and
model in `.env.local` (see `playwright.live.config.ts`). Each task starts on a
local fixture site (`tests/live/sites/`) in browse mode, and passes when the
answer is right and, for navigation tasks, a tab ended on the right page.
Results are written to `test-results/live-tasks.json`.

The set is deliberately small for now. It grows with each phase, and Phase 6
turns it into the model compatibility table.

| Task              | What it checks                                           |
| ----------------- | -------------------------------------------------------- |
| read a table      | Reads a price from a product table                       |
| count rows        | Counts table rows matching a condition                   |
| navigate and read | Follows a link to another page and reads a fact          |
| find a contact    | Finds the right page on its own and reads a phone number |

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

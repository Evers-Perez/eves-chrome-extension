// A small, measured set of browsing tasks for the model in .env.local.
// Each task starts on a local fixture site and checks the answer (and, where
// it matters, where the agent ended up). Results are printed as a table and
// saved to live-results/<model>.json (gitignored); `npm run compat` turns them into docs/compatibility.md.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { expect, test } from '../e2e/fixtures.ts';

const url = process.env.EVES_SERVER_URL ?? '';
const apiKey = process.env.EVES_API_KEY ?? '';
const model = process.env.EVES_MODEL ?? '';
// The name to publish results under (server model names can be private).
const label = process.env.EVES_MODEL_LABEL ?? model;
const quant = process.env.EVES_MODEL_QUANT ?? '';
const serverName = process.env.EVES_SERVER_NAME ?? '';

test.skip(!url || !model, 'Set EVES_SERVER_URL and EVES_MODEL in .env.local');

const site = (name: string) =>
  readFileSync(new URL(`./sites/${name}.html`, import.meta.url), 'utf8');

interface Task {
  name: string;
  prompt: string;
  answer: RegExp;
  /** A path some tab should end on, if the task needs navigation. */
  endsOn?: string;
  /** Text some page must show afterwards (#result), for tasks that act. */
  pageShows?: RegExp;
  /** The page the task starts on (default: the shop). */
  startsOn?: string;
}

const TASKS: Task[] = [
  {
    name: 'read a table',
    prompt: 'What does the flat slate cost?',
    answer: /12(\.00)?/,
  },
  {
    name: 'count rows',
    prompt: 'How many products are sold out? Answer with the number.',
    answer: /\b(2|two)\b/i,
  },
  {
    name: 'navigate and read',
    prompt: 'In which year was this company started? Check their About page.',
    answer: /2004/,
    endsOn: '/about',
  },
  {
    name: 'find a contact',
    prompt: "What is the shop's support phone number?",
    answer: /555[\s-]?0142/,
    endsOn: '/contact',
  },
  {
    name: 'fill and send a form',
    prompt:
      'Send the shop a message with their contact form. Name: Ada Lovelace, email ada@example.com, topic Returns, message "My rock arrived cracked." No newsletter.',
    answer: /\S/,
    endsOn: '/contact',
    pageShows:
      /Thanks, Ada Lovelace\. Topic: Returns\. Email: ada@example\.com\. Message: My rock arrived cracked\.?\. Newsletter: no\./,
  },
  {
    name: 'debug a broken page',
    prompt:
      'When I click "Show my orders" on this page it says something went wrong. Find out why: which request fails, and with what status?',
    answer: /404[\s\S]*orders|orders[\s\S]*404/i,
    startsOn: '/orders',
  },
];

const results: {
  task: string;
  passed: boolean;
  steps: number;
  approvals: number;
  seconds: number;
  answer: string;
  trace: string;
}[] = [];

test.afterAll(() => {
  mkdirSync('live-results', { recursive: true });
  const slug = label.toLowerCase().replace(/[^a-z0-9]+/g, '-');
  const vision = process.env.EVES_MODEL_VISION;
  writeFileSync(
    `live-results/${slug}.json`,
    JSON.stringify(
      {
        model: label,
        quant,
        server: serverName,
        vision: vision === undefined ? null : vision === 'yes',
        date: new Date().toISOString(),
        results,
      },
      null,
      2,
    ),
  );
  console.log(`\nModel: ${model}`);
  console.table(results.map(({ answer: _a, trace: _t, ...r }) => r));
  for (const r of results.filter((x) => !x.passed)) {
    console.log(`${r.task}: ${r.trace} | answer: ${r.answer}`);
  }
});

for (const task of TASKS) {
  test(task.name, async ({ context, extensionId, llm }) => {
    llm.setPage('/', site('store'));
    llm.setPage('/about', site('about'));
    llm.setPage('/contact', site('contact'));
    llm.setPage('/orders', site('orders'));
    const tab = await context.newPage();
    await tab.goto(`${llm.url}${task.startsOn ?? '/'}`);

    const panel = await context.newPage();
    await panel.goto(`chrome-extension://${extensionId}/options.html`);
    await panel.evaluate(
      async ([u, k, m]) => {
        await chrome.storage.local.set({
          settings: {
            server: { baseUrl: u, apiKey: k, model: m },
            mode: 'browse',
            // Act freely on the fixture site; risky actions still ask.
            permissions: { sites: { '127.0.0.1': 'allow' } },
          },
        });
      },
      [url, apiKey, model] as const,
    );
    await panel.goto(`chrome-extension://${extensionId}/sidepanel.html`);

    // The agent may navigate its tab or open a new one; either counts.
    const visited = (path: string) =>
      context
        .pages()
        .some((p) => p.url().startsWith(llm.url) && new URL(p.url()).pathname === path);

    const started = Date.now();
    await panel.getByRole('textbox', { name: 'Message' }).fill(task.prompt);
    await panel.keyboard.press('Enter');
    const reply = panel.locator('.message.assistant').last();
    // Stand in for the user: approve whatever the agent asks for.
    let approvals = 0;
    const approving = { on: true };
    const approver = (async () => {
      while (approving.on) {
        const allow = panel
          .getByRole('alertdialog')
          .getByRole('button', { name: /^(Allow once|Approve plan)$/ });
        if (await allow.count()) {
          await allow
            .first()
            .click()
            .catch(() => undefined);
          approvals++;
        }
        await new Promise((r) => setTimeout(r, 300));
      }
    })();
    const finished = await expect(reply)
      .toHaveAttribute('aria-busy', 'false')
      .then(() => true)
      .catch(() => false);
    approving.on = false;
    await approver;
    const shows = async (pattern: RegExp) => {
      for (const p of context.pages()) {
        if (!p.url().startsWith(llm.url)) continue;
        const text = await p
          .locator('#result')
          .textContent()
          .catch(() => null);
        if (text && pattern.test(text)) return true;
      }
      return false;
    };
    const pageOk = task.pageShows ? await shows(task.pageShows) : true;

    // Collect what happened without waiting on elements that may not exist.
    const answer = (await reply.locator('.markdown').allTextContents()).join('\n');
    const stepTitles = await reply.locator('.step-title').allTextContents();
    const errors = await reply.locator('[role=alert]').allTextContents();
    const passed =
      finished && pageOk && task.answer.test(answer) && (!task.endsOn || visited(task.endsOn));
    results.push({
      task: task.name,
      passed,
      steps: stepTitles.length,
      approvals,
      seconds: Math.round((Date.now() - started) / 1000),
      answer: answer.slice(0, 200),
      trace: [...stepTitles, ...errors, ...(finished ? [] : ['(did not finish)'])].join(' → '),
    });
    expect.soft(finished, 'the run finished').toBe(true);
    expect.soft(answer).toMatch(task.answer);
    if (task.endsOn) expect.soft(visited(task.endsOn), `a tab is on ${task.endsOn}`).toBe(true);
    if (task.pageShows) expect.soft(pageOk, 'the page shows the result').toBe(true);
  });
}

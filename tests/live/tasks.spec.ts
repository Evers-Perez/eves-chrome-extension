// A small, measured set of browsing tasks for the model in .env.local.
// Each task starts on a local fixture site and checks the answer (and, where
// it matters, where the agent ended up). Results are printed as a table and
// saved to test-results/live-tasks.json, to compare models.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { expect, test } from '../e2e/fixtures.ts';

const url = process.env.EVES_SERVER_URL ?? '';
const apiKey = process.env.EVES_API_KEY ?? '';
const model = process.env.EVES_MODEL ?? '';

test.skip(!url || !model, 'Set EVES_SERVER_URL and EVES_MODEL in .env.local');

const site = (name: string) =>
  readFileSync(new URL(`./sites/${name}.html`, import.meta.url), 'utf8');

interface Task {
  name: string;
  prompt: string;
  answer: RegExp;
  /** A path some tab should end on, if the task needs navigation. */
  endsOn?: string;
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
];

const results: {
  task: string;
  passed: boolean;
  steps: number;
  seconds: number;
  answer: string;
  trace: string;
}[] = [];

test.afterAll(() => {
  mkdirSync('test-results', { recursive: true });
  writeFileSync(
    'test-results/live-tasks.json',
    JSON.stringify({ model, date: new Date().toISOString(), results }, null, 2),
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
    const tab = await context.newPage();
    await tab.goto(`${llm.url}/`);

    const panel = await context.newPage();
    await panel.goto(`chrome-extension://${extensionId}/options.html`);
    await panel.evaluate(
      async ([u, k, m]) => {
        await chrome.storage.local.set({
          settings: { server: { baseUrl: u, apiKey: k, model: m }, mode: 'browse' },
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
    const finished = await expect(reply)
      .toHaveAttribute('aria-busy', 'false')
      .then(() => true)
      .catch(() => false);

    // Collect what happened without waiting on elements that may not exist.
    const answer = (await reply.locator('.markdown').allTextContents()).join('\n');
    const stepTitles = await reply.locator('.step-title').allTextContents();
    const errors = await reply.locator('[role=alert]').allTextContents();
    const passed = finished && task.answer.test(answer) && (!task.endsOn || visited(task.endsOn));
    results.push({
      task: task.name,
      passed,
      steps: stepTitles.length,
      seconds: Math.round((Date.now() - started) / 1000),
      answer: answer.slice(0, 200),
      trace: [...stepTitles, ...errors, ...(finished ? [] : ['(did not finish)'])].join(' → '),
    });
    expect.soft(finished, 'the run finished').toBe(true);
    expect.soft(answer).toMatch(task.answer);
    if (task.endsOn) expect.soft(visited(task.endsOn), `a tab is on ${task.endsOn}`).toBe(true);
  });
}

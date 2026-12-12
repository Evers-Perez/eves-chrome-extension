// Builds the model compatibility table in docs/compatibility.md from the live
// task results in live-results/*.json (one file per model; see
// tests/live/tasks.spec.ts). Run with `npm run compat` after `npm run test:live`.
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export interface TaskResult {
  task: string;
  passed: boolean;
  steps: number;
  seconds: number;
}

export interface ModelRun {
  model: string;
  quant?: string;
  server?: string;
  vision?: boolean | null;
  date: string;
  results: TaskResult[];
}

const START = '<!-- compat:start -->';
const END = '<!-- compat:end -->';

const median = (values: number[]): number => {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length === 0) return 0;
  return sorted.length % 2 ? (sorted[mid] ?? 0) : ((sorted[mid - 1] ?? 0) + (sorted[mid] ?? 0)) / 2;
};

const cell = (text: string) => text.replace(/\|/g, '\\|');

/** The summary table, then a pass/fail grid of tasks by model. */
export function buildCompatTable(runs: ModelRun[]): string {
  if (runs.length === 0) return '_No results yet._';
  const sorted = [...runs].sort(
    (a, b) =>
      b.results.filter((r) => r.passed).length - a.results.filter((r) => r.passed).length ||
      a.model.localeCompare(b.model),
  );
  const lines = [
    '| Model | Quantization | Server | Images | Tasks passed | Median steps | Median seconds | Tested |',
    '| --- | --- | --- | --- | --- | --- | --- | --- |',
  ];
  for (const run of sorted) {
    const passed = run.results.filter((r) => r.passed).length;
    const images = run.vision === true ? 'yes' : run.vision === false ? 'no' : '?';
    lines.push(
      `| ${cell(run.model)} | ${cell(run.quant ?? '')} | ${cell(run.server ?? '')} | ${images} | ` +
        `${String(passed)}/${String(run.results.length)} | ` +
        `${String(median(run.results.map((r) => r.steps)))} | ` +
        `${String(median(run.results.map((r) => r.seconds)))} | ${run.date.slice(0, 10)} |`,
    );
  }

  const tasks = [...new Set(sorted.flatMap((r) => r.results.map((t) => t.task)))];
  lines.push('', `| Task | ${sorted.map((r) => cell(r.model)).join(' | ')} |`);
  lines.push(`| --- | ${sorted.map(() => '---').join(' | ')} |`);
  for (const task of tasks) {
    const marks = sorted.map((run) => {
      const result = run.results.find((r) => r.task === task);
      return result === undefined ? '–' : result.passed ? 'pass' : 'fail';
    });
    lines.push(`| ${cell(task)} | ${marks.join(' | ')} |`);
  }
  return lines.join('\n');
}

/** Replaces the generated part of a document, between the markers. */
export function replaceGenerated(doc: string, table: string): string {
  const start = doc.indexOf(START);
  const end = doc.indexOf(END);
  if (start === -1 || end < start) throw new Error(`Missing ${START} … ${END} markers`);
  return `${doc.slice(0, start + START.length)}\n\n${table}\n\n${doc.slice(end)}`;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const dir = 'live-results';
  const runs = readdirSync(dir)
    .filter((f) => f.endsWith('.json'))
    .map((f) => JSON.parse(readFileSync(`${dir}/${f}`, 'utf8')) as ModelRun);
  const path = 'docs/compatibility.md';
  writeFileSync(path, replaceGenerated(readFileSync(path, 'utf8'), buildCompatTable(runs)));
  console.log(`Wrote ${String(runs.length)} model(s) to ${path}. Run prettier on it.`);
}

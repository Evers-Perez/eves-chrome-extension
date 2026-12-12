import { describe, expect, it } from 'vitest';
import {
  buildCompatTable,
  replaceGenerated,
  type ModelRun,
} from '../../../scripts/compat-table.ts';

const run = (model: string, passes: boolean[], vision: boolean | null = true): ModelRun => ({
  model,
  quant: 'Q4_K_M',
  server: 'Ollama',
  vision,
  date: '2026-12-12T10:00:00Z',
  results: passes.map((passed, i) => ({
    task: `task ${String(i + 1)}`,
    passed,
    steps: i + 1,
    seconds: (i + 1) * 10,
  })),
});

describe('buildCompatTable', () => {
  it('ranks models by tasks passed and lists each task', () => {
    const table = buildCompatTable([
      run('Small 3B', [true, false, false], false),
      run('Big 27B', [true, true, true]),
    ]);
    expect(table.split('\n')).toEqual([
      '| Model | Quantization | Server | Images | Tasks passed | Median steps | Median seconds | Tested |',
      '| --- | --- | --- | --- | --- | --- | --- | --- |',
      '| Big 27B | Q4_K_M | Ollama | yes | 3/3 | 2 | 20 | 2026-12-12 |',
      '| Small 3B | Q4_K_M | Ollama | no | 1/3 | 2 | 20 | 2026-12-12 |',
      '',
      '| Task | Big 27B | Small 3B |',
      '| --- | --- | --- |',
      '| task 1 | pass | pass |',
      '| task 2 | pass | fail |',
      '| task 3 | pass | fail |',
    ]);
  });

  it('says when there are no results', () => {
    expect(buildCompatTable([])).toBe('_No results yet._');
  });
});

describe('replaceGenerated', () => {
  it('replaces only the text between the markers', () => {
    const doc = 'Intro\n<!-- compat:start -->\nold\n<!-- compat:end -->\nOutro\n';
    expect(replaceGenerated(doc, 'new')).toBe(
      'Intro\n<!-- compat:start -->\n\nnew\n\n<!-- compat:end -->\nOutro\n',
    );
  });

  it('refuses a document without markers', () => {
    expect(() => replaceGenerated('nothing', 'x')).toThrow(/markers/);
  });
});

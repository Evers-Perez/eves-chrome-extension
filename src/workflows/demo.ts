// A workflow the user demonstrates: what they did, and the prompt that asks
// the agent to do it again.

export interface DemoTarget {
  role: string;
  name: string;
}

export type DemoStep =
  | { kind: 'navigate'; url: string; title?: string }
  | { kind: 'click'; target: DemoTarget }
  | { kind: 'type'; target: DemoTarget; value: string; secret?: boolean }
  | { kind: 'select'; target: DemoTarget; value: string }
  | { kind: 'check'; target: DemoTarget; checked: boolean }
  | { kind: 'key'; key: string; target: DemoTarget };

function label(target: DemoTarget): string {
  const role = target.role === 'textbox' ? 'field' : target.role;
  return target.name ? `the ${role} "${target.name}"` : `the ${role}`;
}

function sameTarget(a: DemoTarget, b: DemoTarget): boolean {
  return a.role === b.role && a.name === b.name;
}

/** Drops noise: repeated loads of the same page and edits superseded later. */
export function tidySteps(steps: DemoStep[]): DemoStep[] {
  const out: DemoStep[] = [];
  for (const step of steps) {
    const last = out.at(-1);
    if (step.kind === 'navigate' && last?.kind === 'navigate') {
      out[out.length - 1] = step;
      continue;
    }
    if (
      (step.kind === 'type' || step.kind === 'select' || step.kind === 'check') &&
      last?.kind === step.kind &&
      sameTarget(last.target, step.target)
    ) {
      out[out.length - 1] = step;
      continue;
    }
    out.push(step);
  }
  return out;
}

export function describeStep(step: DemoStep): string {
  switch (step.kind) {
    case 'navigate':
      return `Go to ${step.url}${step.title ? ` ("${step.title}")` : ''}.`;
    case 'click':
      return `Click ${label(step.target)}.`;
    case 'type':
      return step.secret
        ? `Enter my password in ${label(step.target)} (ask me for it; do not guess).`
        : `Type "${step.value}" into ${label(step.target)}.`;
    case 'select':
      return `Choose "${step.value}" in ${label(step.target)}.`;
    case 'check':
      return `${step.checked ? 'Check' : 'Uncheck'} ${label(step.target)}.`;
    case 'key':
      return `Press ${step.key} in ${label(step.target)}.`;
  }
}

/** The page the workflow starts on, if it started with a page load. */
export function startPageOf(steps: DemoStep[]): string | undefined {
  const first = steps[0];
  return first?.kind === 'navigate' ? first.url : undefined;
}

export function demoToPrompt(steps: DemoStep[]): string {
  const tidy = tidySteps(steps);
  // The start page is opened for the agent, so it need not be a step.
  const body = tidy[0]?.kind === 'navigate' ? tidy.slice(1) : tidy;
  const lines = body.map((s, i) => `${String(i + 1)}. ${describeStep(s)}`);
  return [
    'Repeat this workflow, which I showed you step by step:',
    ...lines,
    '',
    'Check that each step worked before the next. If a page looks different from what these steps expect, stop and tell me what you see.',
  ].join('\n');
}

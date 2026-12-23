import { plural } from './plural.ts';
import { defineTool, ToolError, type ToolResult } from './types.ts';

const MAX_ACTIONS = 20;
const NOT_IN_BATCH = new Set(['batch', 'propose_plan', 'gif_recording']);

interface BatchAction {
  tool: string;
  args?: Record<string, unknown>;
}

export const batch = defineTool<{ actions: BatchAction[] }>({
  name: 'batch',
  description:
    'Run several tool calls in order in one step, e.g. filling a form: [{"tool": "type", "args": {...}}, {"tool": "click", "args": {...}}]. Stops at the first error. Only batch steps whose result you do not need to see before the next one.',
  parameters: {
    type: 'object',
    properties: {
      actions: {
        type: 'array',
        items: {
          type: 'object',
          properties: { tool: { type: 'string' }, args: { type: 'object' } },
          required: ['tool'],
        },
      },
    },
    required: ['actions'],
  },
  readOnly: false,
  async run(args, ctx) {
    const runTool = ctx.runTool;
    if (!runTool) throw new ToolError('Batching is not available.');
    const actions: unknown = args.actions;
    if (!Array.isArray(actions) || actions.length === 0) {
      throw new ToolError('"actions" must be a non-empty list of {"tool", "args"}.');
    }
    if (actions.length > MAX_ACTIONS) {
      throw new ToolError(`Batch at most ${String(MAX_ACTIONS)} actions.`);
    }
    const lines: string[] = [];
    let image: string | undefined;
    for (const [i, raw] of actions.entries()) {
      const n = `${String(i + 1)}.`;
      const action = raw as Partial<BatchAction> | null;
      if (typeof action?.tool !== 'string') {
        throw new ToolError(`Action ${n} needs a "tool" name.`);
      }
      if (NOT_IN_BATCH.has(action.tool)) {
        throw new ToolError(`${action.tool} cannot be batched; call it on its own.`);
      }
      if (ctx.signal.aborted) break;
      let result: ToolResult;
      try {
        result = await runTool(action.tool, action.args ?? {}, ctx);
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        lines.push(`${n} ${action.tool} failed: ${message}`);
        lines.push(`Stopped; ${String(actions.length - i - 1)} action(s) not run.`);
        if (err instanceof ToolError) {
          return { text: lines.join('\n'), summary: `stopped at action ${String(i + 1)}` };
        }
        throw err;
      }
      lines.push(`${n} ${action.tool}: ${result.text}`);
      if (result.image) image = result.image;
    }
    return {
      text: lines.join('\n'),
      ...(image ? { image } : {}),
      summary: plural(lines.length, 'action', 'actions'),
    };
  },
});

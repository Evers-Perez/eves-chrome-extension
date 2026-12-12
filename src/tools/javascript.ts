import { cdp } from '../browser/debugger.ts';
import { authorizeCurrentTab } from './authorize.ts';
import { settle } from './targets.ts';
import { defineTool, stringArg, ToolError } from './types.ts';

const MAX_RESULT = 10_000;

/** Wraps code with return statements as an async function body. */
export function toExpression(code: string): string {
  return /\breturn\b/.test(code) ? `(async () => {\n${code}\n})()` : code;
}

interface EvaluateResult {
  result: { type: string; value?: unknown; description?: string; unserializableValue?: string };
  exceptionDetails?: { text: string; exception?: { description?: string } };
}

export function formatValue(result: EvaluateResult['result']): string {
  if (result.type === 'undefined') return 'undefined';
  if (result.unserializableValue !== undefined) return result.unserializableValue;
  if (result.value !== undefined) {
    const text =
      typeof result.value === 'string' ? result.value : JSON.stringify(result.value, null, 2);
    return text.length > MAX_RESULT
      ? `${text.slice(0, MAX_RESULT)}\n… (${String(text.length - MAX_RESULT)} more characters)`
      : text;
  }
  return result.description ?? result.type;
}

export const javascript = defineTool<{ code: string }>({
  name: 'javascript',
  description:
    'Run JavaScript in the current page (its own context, with access to the DOM and page variables). An expression gives its value; code with return statements runs as the body of an async function. Results are JSON. Prefer read_page, find and the action tools; use this for what they cannot do.',
  parameters: {
    type: 'object',
    properties: { code: { type: 'string' } },
    required: ['code'],
  },
  readOnly: false,
  async run(args, ctx) {
    const code = stringArg(args, 'code');
    if (code.length > 20_000) throw new ToolError('Keep scripts under 20,000 characters.');
    await authorizeCurrentTab(ctx, 'act', 'javascript', `Run this script:\n${code.slice(0, 1500)}`);
    const out = await cdp<EvaluateResult>(ctx.tabs.currentTabId, 'Runtime.evaluate', {
      expression: toExpression(code),
      awaitPromise: true,
      returnByValue: true,
      userGesture: true,
      timeout: 10_000,
    });
    if (out.exceptionDetails) {
      throw new ToolError(
        `The script threw: ${out.exceptionDetails.exception?.description ?? out.exceptionDetails.text}`,
      );
    }
    const value = formatValue(out.result);
    return {
      text: `Result:\n${value}\n${await settle(ctx)}`,
      summary: value.split('\n')[0]?.slice(0, 80) ?? '',
    };
  },
});

import { siteFromInput } from '../permissions/policy.ts';
import { plural } from './plural.ts';
import { defineTool, ToolError } from './types.ts';

export const proposePlan = defineTool<{ steps: string[]; sites: string[] }>({
  name: 'propose_plan',
  description:
    'Show the user your plan before acting: the steps you will take and the sites you will act on. Wait for approval; actions on those sites are then allowed without asking each time.',
  parameters: {
    type: 'object',
    properties: {
      steps: { type: 'array', items: { type: 'string' }, description: 'Short steps, in order.' },
      sites: {
        type: 'array',
        items: { type: 'string' },
        description: 'Sites you will act on, like "example.com".',
      },
    },
    required: ['steps', 'sites'],
  },
  readOnly: true,
  async run(args, ctx) {
    const steps = Array.isArray(args.steps)
      ? args.steps.filter((s): s is string => typeof s === 'string' && s.trim() !== '')
      : [];
    const sites = Array.isArray(args.sites)
      ? args.sites
          .map((s) => (typeof s === 'string' ? siteFromInput(s) : null))
          .filter((s): s is string => s !== null)
      : [];
    if (steps.length === 0) throw new ToolError('"steps" must list at least one step.');
    if (!ctx.proposePlan) throw new ToolError('Plans are not needed; go ahead.');
    await ctx.proposePlan({ steps, sites });
    return {
      text: `The user approved the plan. You may act on: ${sites.join(', ') || '(no sites)'}.`,
      summary: `${plural(steps.length, 'step', 'steps')} approved`,
    };
  },
});

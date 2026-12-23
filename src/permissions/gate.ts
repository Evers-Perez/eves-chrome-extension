// Decides whether the agent may do something, asking the user when needed.
// Every tool calls authorize() before touching a page; a refusal becomes a
// ToolError the model reads, so it can explain or change course.
import { ToolError } from '../tools/types.ts';
import { policyFor, type PermissionSettings } from './policy.ts';
import { riskOf, type ActionTarget } from './risk.ts';

export type AccessKind = 'read' | 'navigate' | 'act';

export interface AccessRequest {
  kind: AccessKind;
  tool: string;
  /** The page being read or acted on, or the navigation target. */
  url: string;
  /** What the action does, in words, for the approval prompt. */
  description: string;
  target?: ActionTarget;
  text?: string;
}

/** once: this action. task: this site, until the task ends. always: save. */
export type ApprovalDecision = 'once' | 'task' | 'always' | 'deny';

/** What asking gives: the person's decision, or a denial because nobody answered in time. */
export type ApprovalAnswer = ApprovalDecision | 'unanswered';

export interface ApprovalRequest {
  approvalId: string;
  tool: string;
  site: string;
  url: string;
  description: string;
  /** Set when the action is risky; such approvals are for this action only. */
  risk?: string;
  /** Set when the user is asked to approve a plan rather than one action. */
  plan?: {
    steps: string[];
    sites: string[];
    /** Whether risky actions on those sites are still asked about. */
    confirmRisky: boolean;
  };
}

export interface GateDeps {
  settings: () => PermissionSettings;
  ask: (request: ApprovalRequest) => Promise<ApprovalAnswer>;
  /** Saves "always allow" for a site. */
  allowSite: (site: string) => Promise<void>;
  newId?: () => string;
}

export class PermissionGate {
  private readonly allowedForTask = new Set<string>();
  private planSites: Set<string> | null = null;
  private counter = 0;

  constructor(private readonly deps: GateDeps) {}

  /** Records an approved plan: actions on its sites no longer prompt. */
  approvePlan(sites: string[]): void {
    this.planSites = new Set(sites);
  }

  get planApproved(): boolean {
    return this.planSites !== null;
  }

  async authorize(req: AccessRequest): Promise<void> {
    const settings = this.deps.settings();
    const decision = policyFor(req.url, settings);
    if (decision.policy === 'block') {
      throw new ToolError(
        `Not allowed on ${decision.site}: ${decision.reason ?? 'the user blocked this site'}. Do not try to work around this; tell the user.`,
        // A tab that has not started to load has no address, so no site to name.
        decision.site
          ? `Eves isn't allowed on ${decision.site}. ${decision.reason ?? 'You blocked this site.'}`
          : undefined,
      );
    }
    if (req.kind !== 'act') return;

    if (settings.requirePlan && !this.planSites) {
      throw new ToolError(
        'Before acting, call propose_plan with your plan and wait for the user to approve it.',
        'Eves needs you to approve a plan first.',
      );
    }

    const risk = settings.confirmRisky
      ? riskOf({
          tool: req.tool,
          url: req.url,
          ...(req.target ? { target: req.target } : {}),
          ...(req.text !== undefined ? { text: req.text } : {}),
        })
      : null;
    const covered =
      decision.policy === 'allow' ||
      this.allowedForTask.has(decision.site) ||
      (this.planSites !== null && [...this.planSites].some((s) => sameSite(s, decision.site)));
    if (covered && !risk) return;

    const answer = await this.deps.ask({
      approvalId: this.deps.newId?.() ?? `approval-${String(++this.counter)}`,
      tool: req.tool,
      site: decision.site,
      url: req.url,
      description: req.description,
      ...(risk ? { risk } : {}),
    });
    switch (answer) {
      case 'deny':
      case 'unanswered':
        throw new ToolError(
          'The user declined this action. Do not retry it; ask the user how to proceed.',
          answer === 'deny' ? 'You denied this action.' : undefined,
        );
      case 'task':
        if (!risk) this.allowedForTask.add(decision.site);
        return;
      case 'always':
        if (!risk) {
          this.allowedForTask.add(decision.site);
          await this.deps.allowSite(decision.site);
        }
        return;
      case 'once':
        return;
    }
  }
}

function sameSite(a: string, b: string): boolean {
  const x = a.toLowerCase().replace(/^www\./, '');
  const y = b.toLowerCase().replace(/^www\./, '');
  return x === y || y.endsWith(`.${x}`) || x.endsWith(`.${y}`);
}

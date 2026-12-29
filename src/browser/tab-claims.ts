// Which run is working in which tab. A tab belongs to at most one run (an
// agent task, or the MCP bridge) at a time, so two tasks never act on the
// same page, and each run lets go of exactly its own tabs when it ends.
import { ToolError } from '../tools/types.ts';

/** The owner used for the MCP bridge's calls. */
export const BRIDGE_OWNER = 'bridge';

const owners = new Map<number, string>();

/** Thrown when a tab is already in use by another run. */
export class TabBusyError extends ToolError {
  constructor(readonly tabId: number) {
    super(
      'Eves is already working in this tab on another task. Stop that task first, or start this one in another tab.',
    );
    this.name = 'TabBusyError';
  }
}

/** The run working in a tab, if any. */
export function ownerOf(tabId: number): string | undefined {
  return owners.get(tabId);
}

/** The tabs among these that no other run holds: the run's own, and those nobody has. */
export function tabsOpenTo(
  owner: string,
  tabIds: readonly number[],
  holder: (tabId: number) => string | undefined,
): number[] {
  return tabIds.filter((id) => (holder(id) ?? owner) === owner);
}

/** Takes a tab for a run; throws TabBusyError if another run has it. */
export function claimTab(owner: string, tabId: number): void {
  const current = owners.get(tabId);
  if (current !== undefined && current !== owner) throw new TabBusyError(tabId);
  owners.set(tabId, owner);
}

/** Lets go of every tab a run holds, and returns them. */
export function releaseTabs(owner: string): number[] {
  const released: number[] = [];
  for (const [tabId, held] of owners) {
    if (held === owner) {
      owners.delete(tabId);
      released.push(tabId);
    }
  }
  return released;
}

/** The tabs a run holds. */
export function tabsOf(owner: string): number[] {
  return [...owners].filter(([, held]) => held === owner).map(([tabId]) => tabId);
}

/** A closed tab belongs to nobody. */
export function forgetClaim(tabId: number): void {
  owners.delete(tabId);
}

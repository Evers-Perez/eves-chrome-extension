import type { ConversationSummary } from '../../storage/history.ts';

export type Group = 'Today' | 'Yesterday' | 'Earlier';

export function groupFor(time: number, now = Date.now()): Group {
  const start = new Date(now);
  start.setHours(0, 0, 0, 0);
  if (time >= start.getTime()) return 'Today';
  start.setDate(start.getDate() - 1);
  if (time >= start.getTime()) return 'Yesterday';
  return 'Earlier';
}

/** Splits a newest-first list into date groups, keeping the order. */
export function groupConversations(
  list: ConversationSummary[],
  now = Date.now(),
): { group: Group; items: ConversationSummary[] }[] {
  const groups: { group: Group; items: ConversationSummary[] }[] = [];
  for (const c of list) {
    const group = groupFor(c.updatedAt, now);
    const last = groups.at(-1);
    if (last?.group === group) last.items.push(c);
    else groups.push({ group, items: [c] });
  }
  return groups;
}

import { describe, expect, it } from 'vitest';
import { groupConversations, groupFor } from '../../../src/entrypoints/sidepanel/history-groups.ts';
import type { ConversationSummary } from '../../../src/storage/history.ts';

const now = new Date(2026, 11, 15, 9, 30).getTime();
const at = (y: number, m: number, d: number, h = 12) => new Date(y, m, d, h).getTime();

function summary(id: string, updatedAt: number): ConversationSummary {
  return { id, title: id, createdAt: updatedAt, updatedAt, turns: 2, source: 'panel' };
}

describe('history groups', () => {
  it('puts each time in today, yesterday or earlier by calendar day', () => {
    expect(groupFor(at(2026, 11, 15, 0), now)).toBe('Today');
    expect(groupFor(at(2026, 11, 14, 23), now)).toBe('Yesterday');
    expect(groupFor(at(2026, 11, 14, 0), now)).toBe('Yesterday');
    expect(groupFor(at(2026, 11, 13, 23), now)).toBe('Earlier');
  });

  it('keeps the newest-first order and skips empty groups', () => {
    const groups = groupConversations(
      [
        summary('a', at(2026, 11, 15)),
        summary('b', at(2026, 11, 15)),
        summary('c', at(2026, 10, 2)),
      ],
      now,
    );
    expect(groups.map((g) => [g.group, g.items.map((c) => c.id)])).toEqual([
      ['Today', ['a', 'b']],
      ['Earlier', ['c']],
    ]);
  });
});

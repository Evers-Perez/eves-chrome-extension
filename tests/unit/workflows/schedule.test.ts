import { describe, expect, it } from 'vitest';
import {
  describeSchedule,
  nextRunAfter,
  scheduleProblem,
  type Schedule,
} from '../../../src/workflows/schedule.ts';

// Local times, so the tests hold in any time zone.
const at = (y: number, m: number, d: number, h = 0, min = 0) =>
  new Date(y, m - 1, d, h, min).getTime();

describe('nextRunAfter', () => {
  it('runs daily schedules later today or tomorrow', () => {
    const daily: Schedule = { kind: 'daily', time: '08:30' };
    expect(nextRunAfter(daily, at(2026, 12, 14, 7, 0))).toBe(at(2026, 12, 14, 8, 30));
    expect(nextRunAfter(daily, at(2026, 12, 14, 8, 30))).toBe(at(2026, 12, 15, 8, 30));
    expect(nextRunAfter(daily, at(2026, 12, 31, 23, 0))).toBe(at(2027, 1, 1, 8, 30));
  });

  it('runs weekly schedules on the chosen days', () => {
    // 2026-12-14 is a Monday.
    const weekdays: Schedule = { kind: 'weekly', time: '09:00', days: [1, 2, 3, 4, 5] };
    expect(nextRunAfter(weekdays, at(2026, 12, 18, 10, 0))).toBe(at(2026, 12, 21, 9, 0));
    const sunday: Schedule = { kind: 'weekly', time: '18:00', days: [0] };
    expect(nextRunAfter(sunday, at(2026, 12, 20, 18, 0))).toBe(at(2026, 12, 27, 18, 0));
    expect(nextRunAfter(sunday, at(2026, 12, 20, 17, 59))).toBe(at(2026, 12, 20, 18, 0));
  });

  it('counts intervals from the last run', () => {
    const every6: Schedule = { kind: 'interval', everyHours: 6 };
    const now = at(2026, 12, 14, 12, 0);
    expect(nextRunAfter(every6, now)).toBe(now + 6 * 3_600_000);
    expect(nextRunAfter(every6, now, now - 3_600_000)).toBe(now + 5 * 3_600_000);
    // Long overdue (the browser was closed): run one period from now.
    expect(nextRunAfter(every6, now, now - 48 * 3_600_000)).toBe(now + 6 * 3_600_000);
  });

  it('refuses broken schedules', () => {
    expect(nextRunAfter({ kind: 'daily', time: '25:00' }, 0)).toBeNull();
    expect(scheduleProblem({ kind: 'weekly', time: '08:00', days: [] })).toMatch(/day/);
    expect(scheduleProblem({ kind: 'interval', everyHours: 5 })).toMatch(/often/);
  });
});

describe('describeSchedule', () => {
  it('describes schedules in words', () => {
    expect(describeSchedule({ kind: 'daily', time: '07:00' })).toBe('Every day at 07:00');
    expect(describeSchedule({ kind: 'weekly', time: '09:00', days: [5, 1, 2, 3, 4] })).toBe(
      'Weekdays at 09:00',
    );
    expect(describeSchedule({ kind: 'weekly', time: '09:00', days: [6, 0] })).toBe(
      'Sun, Sat at 09:00',
    );
    expect(describeSchedule({ kind: 'interval', everyHours: 1 })).toBe('Every hour');
  });

  it('calls all seven days every day', () => {
    expect(describeSchedule({ kind: 'weekly', time: '09:00', days: [6, 0, 1, 2, 3, 4, 5] })).toBe(
      'Every day at 09:00',
    );
    // Six days are still listed.
    expect(describeSchedule({ kind: 'weekly', time: '09:00', days: [1, 2, 3, 4, 5, 6] })).toBe(
      'Mon, Tue, Wed, Thu, Fri, Sat at 09:00',
    );
  });
});

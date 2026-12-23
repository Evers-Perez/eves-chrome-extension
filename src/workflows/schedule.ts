// When a scheduled shortcut runs next. Times are in the browser's local time
// zone, so "daily at 08:00" follows daylight saving changes.

export type Schedule =
  | { kind: 'daily'; time: string }
  /** days: 0 = Sunday … 6 = Saturday. */
  | { kind: 'weekly'; time: string; days: number[] }
  | { kind: 'interval'; everyHours: number };

export const INTERVAL_HOURS = [1, 2, 3, 4, 6, 8, 12, 24] as const;

const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export function parseTime(time: string): { hours: number; minutes: number } | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(time.trim());
  if (!m) return null;
  const hours = Number(m[1]);
  const minutes = Number(m[2]);
  if (hours > 23 || minutes > 59) return null;
  return { hours, minutes };
}

/** A message for the user when the schedule cannot run, or null if it is fine. */
export function scheduleProblem(schedule: Schedule): string | null {
  switch (schedule.kind) {
    case 'daily':
      return parseTime(schedule.time) ? null : 'Enter a time like 08:30.';
    case 'weekly':
      if (!parseTime(schedule.time)) return 'Enter a time like 08:30.';
      return schedule.days.some((d) => d >= 0 && d <= 6) ? null : 'Choose at least one day.';
    case 'interval':
      return (INTERVAL_HOURS as readonly number[]).includes(schedule.everyHours)
        ? null
        : 'Choose how often it runs.';
  }
}

/**
 * The first run time strictly after `after`. Interval schedules count from
 * the last run, or from `after` when there was none.
 */
export function nextRunAfter(schedule: Schedule, after: number, lastRunAt?: number): number | null {
  if (scheduleProblem(schedule)) return null;
  if (schedule.kind === 'interval') {
    const period = schedule.everyHours * 3_600_000;
    const next = (lastRunAt ?? after) + period;
    return next > after ? next : after + period;
  }
  const time = parseTime(schedule.time);
  if (!time) return null;
  const days = schedule.kind === 'weekly' ? new Set(schedule.days) : null;
  const start = new Date(after);
  for (let offset = 0; offset <= 7; offset++) {
    const candidate = new Date(
      start.getFullYear(),
      start.getMonth(),
      start.getDate() + offset,
      time.hours,
      time.minutes,
    );
    if (candidate.getTime() <= after) continue;
    if (days && !days.has(candidate.getDay())) continue;
    return candidate.getTime();
  }
  return null;
}

export function describeSchedule(schedule: Schedule): string {
  switch (schedule.kind) {
    case 'daily':
      return `Every day at ${schedule.time}`;
    case 'weekly': {
      const days = [...schedule.days].sort((a, b) => a - b);
      const names =
        days.join() === '0,1,2,3,4,5,6'
          ? 'Every day'
          : days.join() === '1,2,3,4,5'
            ? 'Weekdays'
            : days.map((d) => DAY_NAMES[d]).join(', ');
      return `${names} at ${schedule.time}`;
    }
    case 'interval':
      return schedule.everyHours === 1
        ? 'Every hour'
        : `Every ${String(schedule.everyHours)} hours`;
  }
}

import { addCalendarDays, createWallClock } from './scheduling.ts';
import type { DashboardClass } from './dashboard.ts';

export type ReminderPlan = { key: string; at: number; title: string; body: string };
type Day = { on: string; classes: readonly DashboardClass[] };
type Invoice = { key: string; dueOn: string; balanceMinor: number };

export function planLocalReminders(input: {
  now: number;
  timezone: string;
  days: readonly Day[];
  invoices: readonly Invoice[];
  limit?: number;
}) {
  const clock = createWallClock(input.timezone);
  const today = clock.dateAt(input.now);
  const limit = Math.max(0, Math.min(48, input.limit ?? 48));
  const end = addCalendarDays(today, 6);
  const planned = new Map<string, ReminderPlan>();
  const add = (key: string, at: number | null, title: string, body: string) => {
    if (at !== null && at > input.now + 1000) planned.set(key, { key, at, title, body });
  };
  const dueDates = new Set<string>();
  let overdue = false;
  for (const invoice of input.invoices) {
    if (invoice.balanceMinor <= 0) continue;
    if (invoice.dueOn < today) overdue = true;
    else if (invoice.dueOn <= end) dueDates.add(invoice.dueOn);
  }
  for (const { on, classes } of input.days) {
    if (on < today || on > end) continue;
    const open = classes.filter(
      (item) => item.status === 'scheduled' || item.status === 'awaiting-result',
    );
    for (const item of open) {
      if (item.status !== 'scheduled') continue;
      add(
        'class:' + item.key,
        item.startsAt - 30 * 60_000,
        item.replacement ? 'TutorFlow: Changed class time' : 'TutorFlow: Upcoming class',
        'A class starts in 30 minutes. Open Schedule for details.',
      );
    }
    if (open.length > 0) {
      add(
        'agenda:' + on,
        clock.resolve(on, '08:00'),
        'TutorFlow: Today’s classes',
        'Open Schedule to see today’s classes.',
      );
      // An evening check should not fire while the last scheduled class is expected to start.
      const evening = clock.resolve(on, '21:00');
      if (evening !== null && open.some((item) => item.startsAt < evening))
        add(
          'attendance:' + on,
          evening,
          'TutorFlow: Attendance check',
          'Open Schedule to confirm any remaining attendance.',
        );
    }
  }
  for (const dueOn of dueDates) {
    add(
      'due:' + dueOn,
      clock.resolve(dueOn, '09:00'),
      'TutorFlow: Tuition is due',
      'Open Payments to see what is due today.',
    );
    const previous = addCalendarDays(dueOn, -1);
    add(
      'upcoming:' + previous,
      clock.resolve(previous, '09:00'),
      'TutorFlow: Upcoming tuition',
      'A tuition payment is due tomorrow.',
    );
  }
  if (overdue) {
    const next = addCalendarDays(today, 1);
    add(
      'overdue:' + today,
      clock.resolve(today, '09:30'),
      'TutorFlow: Overdue tuition',
      'Open Payments to review overdue balances.',
    );
    add(
      'overdue:' + next,
      clock.resolve(next, '09:30'),
      'TutorFlow: Overdue tuition',
      'Open Payments to review overdue balances.',
    );
  }
  return [...planned.values()]
    .sort((a, b) => a.at - b.at || a.key.localeCompare(b.key))
    .slice(0, limit);
}

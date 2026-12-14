import type { ClassSnapshot } from './attendance.ts';
import {
  addCalendarDays,
  createWallClock,
  weeklyOccurrences,
  type ClassOccurrence,
  type WeeklySchedule,
} from './scheduling.ts';

type Rule = WeeklySchedule & { id: string; timezone: string };
type Move = {
  scheduleId: string;
  original: ClassOccurrence;
  replacement: ClassOccurrence;
  kind: 'rescheduled' | 'makeup';
};
export type DashboardClass = {
  key: string;
  startsAt: number;
  studentId: string;
  title: string;
  status: ClassSnapshot['outcome']['status'] | 'scheduled' | 'awaiting-result';
  replacement?: Move['kind'];
  batchId?: string;
};

export function dashboardAgenda(
  rules: readonly Rule[],
  moves: readonly Move[],
  results: readonly ClassSnapshot[],
  today: string,
  timezone: string,
  now: number,
) {
  const clock = createWallClock(timezone);
  const forToday = (instant: number) => clock.dateAt(instant) === today;
  const identity = (id: string, date: string) => id + ':' + date;
  const byRule = new Map(rules.map((rule) => [rule.id, rule]));
  const moved = new Set(moves.map((move) => identity(move.scheduleId, move.original.localDate)));
  const saved = new Map(
    results.map((result) => [
      identity(result.scheduleId, result.originalLocalDate ?? result.localDate),
      result,
    ]),
  );
  const rows = new Map<string, DashboardClass>();
  const normalize = (rule: Rule, key: string, startsAt: number, replacement?: Move['kind']) => {
    if (!forToday(startsAt) || saved.has(key)) return;
    rows.set(key, {
      key,
      title: rule.title,
      studentId: rule.studentId,
      batchId: rule.batchId,
      startsAt,
      status: startsAt > now ? 'scheduled' : 'awaiting-result',
      replacement,
    });
  };
  for (const rule of rules) {
    // A tutoring schedule can keep a different timezone from the current profile.
    const occurrences = weeklyOccurrences(
      rule,
      addCalendarDays(today, -2),
      addCalendarDays(today, 2),
      rule.timezone,
    ).occurrences;
    for (const occurrence of occurrences) {
      const key = identity(rule.id, occurrence.localDate);
      if (!moved.has(key)) normalize(rule, key, occurrence.startsAt);
    }
  }
  for (const move of moves) {
    const rule = byRule.get(move.scheduleId);
    if (rule)
      normalize(
        rule,
        identity(rule.id, move.original.localDate),
        move.replacement.startsAt,
        move.kind,
      );
  }
  const kindByKey = new Map(
    moves.map((row) => [identity(row.scheduleId, row.original.localDate), row.kind]),
  );
  for (const [key, result] of saved) {
    if (!forToday(result.startsAt)) continue;
    rows.set(key, {
      key,
      startsAt: result.startsAt,
      title: result.title,
      studentId: result.studentId,
      batchId: byRule.get(result.scheduleId)?.batchId,
      status: result.outcome.status,
      replacement: kindByKey.get(key),
    });
  }
  return [...rows.values()].sort((a, b) => a.startsAt - b.startsAt || a.key.localeCompare(b.key));
}

export type UpcomingClass = DashboardClass & { localDate: string };
export type UpcomingBatchClass = UpcomingClass & { batchId: string; studentCount: number };

/** How many classes are taught, where a batch taught together is one class. */
export function countClasses(rows: readonly DashboardClass[]) {
  return new Set(rows.map((row) => (row.batchId ? row.batchId + '@' + row.startsAt : row.key)))
    .size;
}

/**
 * What is still to be taught: every open class of today, or else the next one within a week.
 * Students taught alone are listed one by one; a batch is one row for all its students.
 */
export function upcomingClasses(
  rules: readonly Rule[],
  moves: readonly Move[],
  results: readonly ClassSnapshot[],
  today: string,
  timezone: string,
  now: number,
  activeStudents: ReadonlySet<string>,
): { singles: UpcomingClass[]; batches: UpcomingBatchClass[] } {
  const singles: UpcomingClass[] = [];
  const batches = new Map<string, UpcomingBatchClass>();
  const settled = new Set<string>();
  for (let offset = 0; offset < 7; offset++) {
    const localDate = addCalendarDays(today, offset);
    const found = new Set<string>();
    for (const row of dashboardAgenda(rules, moves, results, localDate, timezone, now)) {
      if (row.status !== 'scheduled' && row.status !== 'awaiting-result') continue;
      if (!activeStudents.has(row.studentId)) continue;
      const { batchId } = row;
      const group = batchId ? 'batch:' + batchId : 'single:' + row.studentId + ':' + row.title;
      if (settled.has(group)) continue;
      found.add(group);
      if (!batchId) {
        singles.push({ ...row, localDate });
        continue;
      }
      const key = batchId + '@' + row.startsAt;
      const shared = batches.get(key);
      if (shared) shared.studentCount++;
      else batches.set(key, { ...row, key, batchId, localDate, studentCount: 1 });
    }
    for (const group of found) settled.add(group);
  }
  return { singles, batches: [...batches.values()] };
}

export function summarizeInvoiceBalances(
  invoices: readonly { balanceMinor: number; dueStatus: string }[],
) {
  let outstanding = 0n;
  let overdue = 0n;
  let openCount = 0;
  for (const invoice of invoices) {
    if (!Number.isSafeInteger(invoice.balanceMinor) || invoice.balanceMinor < 0)
      throw new Error('Invalid invoice balance.');
    const value = BigInt(invoice.balanceMinor);
    outstanding += value;
    if (invoice.dueStatus === 'overdue') overdue += value;
    if (value > 0n) openCount++;
  }
  if (outstanding > BigInt(Number.MAX_SAFE_INTEGER))
    throw new RangeError('Invoice balances exceed the supported range.');
  return { outstandingMinor: Number(outstanding), overdueMinor: Number(overdue), openCount };
}

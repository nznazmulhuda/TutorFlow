import { expect, test } from 'vitest';
import {
  countClasses,
  dashboardAgenda,
  summarizeInvoiceBalances,
  upcomingClasses,
} from './dashboard.ts';
import { weeklyScheduleInput } from './scheduling.ts';

const timezone = 'Asia/Dhaka';
const today = '2026-12-09';
const now = Date.parse(today + 'T05:00:00Z');
const rule = {
  ...weeklyScheduleInput.parse({
    studentId: 'student',
    title: 'Physics',
    weekdays: [3],
    startTime: '15:00',
    durationMinutes: 60,
    startsOn: today,
  }),
  id: 'rule',
  timezone,
};
const cancelled = {
  scheduleId: 'rule',
  studentId: 'student',
  studentName: 'Test student',
  title: 'Physics',
  timezone,
  localDate: today,
  startsAt: Date.parse(today + 'T09:00:00Z'),
  endsAt: Date.parse(today + 'T10:00:00Z'),
  recordedAt: now,
  outcome: { status: 'cancelled' as const, notes: '' },
};

test('uses the final cancellation result in place of a scheduled occurrence', () => {
  expect(dashboardAgenda([rule], [], [cancelled], today, timezone, now)).toMatchObject([
    { key: 'rule:' + today, status: 'cancelled' },
  ]);
});

test('uses only the replacement start and original identity', () => {
  const startsAt = Date.parse(today + 'T11:00:00Z');
  const original = {
    localDate: today,
    startsAt: cancelled.startsAt,
    endsAt: cancelled.endsAt,
    busyUntil: cancelled.endsAt,
  };
  const replacement = {
    localDate: today,
    startsAt,
    endsAt: startsAt + 3_600_000,
    busyUntil: startsAt + 3_600_000,
  };
  const moves = [{ scheduleId: rule.id, original, replacement, kind: 'rescheduled' as const }];
  expect(dashboardAgenda([rule], moves, [], today, timezone, now)).toEqual([
    {
      key: 'rule:' + today,
      startsAt,
      title: 'Physics',
      studentId: 'student',
      status: 'scheduled',
      replacement: 'rescheduled',
    },
  ]);
  expect(dashboardAgenda([rule], moves, [], today, timezone, startsAt + 1)[0]?.status).toBe(
    'awaiting-result',
  );
});

test('lists single students one by one and a batch once, today first and then the next class', () => {
  const alone = { ...rule, id: 'alone', studentId: 'solo', title: 'Biology', weekdays: [3, 5] };
  const inBatch = ['a', 'b', 'paused'].map((studentId) => ({
    ...rule,
    id: 'rule-' + studentId,
    studentId,
    title: 'SSC Physics',
    batchId: 'ssc',
  }));
  const rules = [alone, ...inBatch];
  const active = new Set(['solo', 'a', 'b']);
  const open = upcomingClasses(rules, [], [], today, timezone, now, active);
  expect(open.singles.map((row) => [row.studentId, row.localDate])).toEqual([['solo', today]]);
  expect(open.batches).toMatchObject([
    { batchId: 'ssc', title: 'SSC Physics', studentCount: 2, localDate: today },
  ]);
  expect(countClasses(dashboardAgenda(rules, [], [], today, timezone, now))).toBe(2);

  const taught = rules.map((item) => ({
    ...cancelled,
    scheduleId: item.id,
    studentId: item.studentId,
    title: item.title,
  }));
  const later = upcomingClasses(rules, [], taught, today, timezone, now, active);
  expect(later.singles.map((row) => row.localDate)).toEqual(['2026-12-11']);
  expect(later.batches).toEqual([]);
});

test('renders schedule dates in the profile timezone and sums balances exactly', () => {
  const lateUtc = { ...rule, timezone: 'UTC', startTime: '23:30' };
  expect(dashboardAgenda([lateUtc], [], [], '2026-12-10', timezone, now)).toHaveLength(1);
  expect(dashboardAgenda([lateUtc], [], [], today, timezone, now)).toHaveLength(0);
  expect(
    summarizeInvoiceBalances([
      { balanceMinor: 100_001, dueStatus: 'overdue' },
      { balanceMinor: 10, dueStatus: 'upcoming' },
      { balanceMinor: 0, dueStatus: 'settled' },
    ]),
  ).toEqual({ outstandingMinor: 100_011, overdueMinor: 100_001, openCount: 2 });
});

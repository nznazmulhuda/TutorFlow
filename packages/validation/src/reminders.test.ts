import { expect, it } from 'vitest';
import { planLocalReminders } from './reminders.ts';
import type { DashboardClass } from './dashboard.ts';

const now = Date.parse('2026-12-09T01:00:00Z');
const timezone = 'Asia/Dhaka';
const row = {
  key: 'synthetic',
  title: 'Private name',
  studentId: 'sample',
  startsAt: now + 4 * 3_600_000,
  status: 'scheduled',
} satisfies DashboardClass;

it('uses the tutor timezone, no student details, and stable deduplicated keys', () => {
  const result = planLocalReminders({
    now,
    timezone,
    days: [{ on: '2026-12-09', classes: [row, row] }],
    invoices: [],
  });
  expect(result.find((entry) => entry.key === 'class:synthetic')?.at).toBe(
    row.startsAt - 30 * 60_000,
  );
  expect(result.find((entry) => entry.key === 'agenda:2026-12-09')?.at).toBe(
    Date.parse('2026-12-09T02:00:00Z'),
  );
  expect(result.filter((entry) => entry.key === 'class:synthetic')).toHaveLength(1);
  expect(JSON.stringify(result)).not.toContain(row.title);
});

it('excludes finalized classes and settled invoices, and limits queued reminders', () => {
  const result = planLocalReminders({
    now,
    timezone,
    days: [{ on: '2026-12-09', classes: [{ ...row, status: 'cancelled' }] }],
    invoices: [
      { key: 'paid', dueOn: '2026-12-09', balanceMinor: 0 },
      { key: 'overdue', dueOn: '2026-12-08', balanceMinor: 100 },
    ],
    limit: 1,
  });
  expect(result.map((entry) => entry.key)).toEqual(['overdue:2026-12-09']);
});

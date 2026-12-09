import { expect, test } from 'vitest';
import {
  addCalendarDays,
  createWallClock,
  occurrencesConflict,
  replacementOccurrence,
  weeklyOccurrences,
  weeklyScheduleInput,
} from './scheduling.ts';

test('weekly schedule follows the tutor timezone across calendar and date boundaries', () => {
  const schedule = weeklyScheduleInput.parse({
    studentId: 'student1',
    title: 'Math',
    weekdays: [3],
    startTime: '08:00',
    durationMinutes: 60,
    startsOn: '2026-12-01',
  });
  const { occurrences } = weeklyOccurrences(schedule, '2026-12-08', '2026-12-16', 'Asia/Dhaka');
  expect(occurrences.map(({ startsAt }) => new Date(startsAt).toISOString())).toEqual([
    '2026-12-09T02:00:00.000Z',
    '2026-12-16T02:00:00.000Z',
  ]);
  expect(addCalendarDays('2028-02-28', 1)).toBe('2028-02-29');
});

test('rejects nonexistent or repeated local times rather than silently picking one', () => {
  const clock = createWallClock('America/New_York');
  expect(clock.resolve('2026-03-08', '02:30')).toBeNull();
  expect(clock.resolve('2026-11-01', '01:30')).toBeNull();
  expect(clock.resolve('2026-11-01', '03:30')).not.toBeNull();
});

test('preserves adjacent slots and flags travel buffer overlap', () => {
  const first = { localDate: '2026-12-09', startsAt: 0, endsAt: 100, busyUntil: 120 };
  expect(occurrencesConflict(first, { ...first, startsAt: 110, endsAt: 200, busyUntil: 200 })).toBe(
    true,
  );
  expect(occurrencesConflict(first, { ...first, startsAt: 120, endsAt: 200, busyUntil: 200 })).toBe(
    false,
  );
});

test('one-off replacements follow the schedule timezone and carry travel past midnight', () => {
  const rule = weeklyScheduleInput.parse({
    studentId: 'student1',
    title: 'Math',
    weekdays: [3],
    startTime: '08:00',
    durationMinutes: 60,
    travelBufferMinutes: 30,
    startsOn: '2026-12-01',
  });
  const moved = replacementOccurrence(
    { localDate: '2026-12-11', startTime: '23:00' },
    rule,
    'Asia/Dhaka',
  );
  const nextDay = replacementOccurrence(
    { localDate: '2026-12-12', startTime: '00:15' },
    rule,
    'Asia/Dhaka',
  );
  expect(moved && new Date(moved.startsAt).toISOString()).toBe('2026-12-11T17:00:00.000Z');
  expect(moved && nextDay && occurrencesConflict(moved, nextDay)).toBe(true);
  expect(
    replacementOccurrence(
      { localDate: '2026-11-01', startTime: '01:30' },
      rule,
      'America/New_York',
    ),
  ).toBeNull();
});

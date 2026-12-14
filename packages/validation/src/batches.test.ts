import { expect, test } from 'vitest';
import { batchInput, planFromTerms, scheduleFromTerms } from './batches.ts';
import { invoicesThrough } from './billing.ts';
import { weeklyDhakaRulesOverlap } from './scheduling-sync.ts';

const batch = batchInput.parse({
  name: 'Class 9 Math',
  startsOn: '2026-01-01',
  endsOn: null,
  terms: {
    payment: { kind: 'calendar-month', amountMinor: 100000 },
    timing: { type: 'fixed', weekdays: [0, 2], startTime: '16:00', durationMinutes: 60 },
  },
});
const member = (studentId: string, batchId?: string) =>
  scheduleFromTerms(batch.terms, {
    studentId,
    title: batch.name,
    startsOn: batch.startsOn,
    endsOn: null,
    ...(batchId ? { batchId } : {}),
  })!;

test('students of one batch share a class; other classes at that time still clash', () => {
  expect(weeklyDhakaRulesOverlap(member('a', 'b1'), member('b', 'b1'))).toBe(false);
  expect(weeklyDhakaRulesOverlap(member('a', 'b1'), member('b', 'b2'))).toBe(true);
  expect(weeklyDhakaRulesOverlap(member('a', 'b1'), member('b'))).toBe(true);
});

test('flexible timing gives no weekly class', () => {
  const terms = { ...batch.terms, timing: { type: 'flexible' as const } };
  expect(
    scheduleFromTerms(terms, {
      studentId: 'a',
      title: 'Any',
      startsOn: '2026-01-01',
      endsOn: null,
    }),
  ).toBeNull();
});

test('billing stops after the last date of the tuition', () => {
  const plan = planFromTerms(batch.terms, 'v1', '2026-01-01', '2026-02-10');
  const issued = invoicesThrough('a', [plan], [], [], '2026-06-30');
  expect(issued.map((row) => row.opensOn)).toEqual(['2026-01-01', '2026-02-01']);
  const perClass = planFromTerms(
    { ...batch.terms, payment: { kind: 'class-based', amountMinor: 500, classesPerCycle: 1 } },
    'v2',
    '2026-01-01',
    '2026-01-05',
  );
  const sessions = [
    { id: 'x', on: '2026-01-04' },
    { id: 'y', on: '2026-01-06' },
  ];
  expect(
    invoicesThrough('a', [perClass], [], sessions, '2026-06-30').flatMap((row) => row.sessionIds),
  ).toEqual(['x']);
});

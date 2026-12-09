import { expect, test } from 'vitest';
import {
  billingPlan,
  classBillingPeriods,
  invoiceBalance,
  invoicesThrough,
  monthlyBillingPeriod,
  nextBillingPause,
} from './billing.ts';

const base = {
  versionId: 'example',
  startsOn: '2028-01-31',
  amountMinor: 500_000,
  dueAfterDays: 2,
};
test('calendar-month period begins on enrollment, uses the month end and a stable period key', () => {
  const plan = billingPlan.parse({ ...base, kind: 'calendar-month' });
  if (plan.kind === 'class-based') throw new Error('Expected monthly plan');
  expect(monthlyBillingPeriod(plan, 0)).toEqual({
    key: 'example:calendar-month:2028-01-01',
    opensOn: '2028-01-31',
    closesOn: '2028-01-31',
    dueOn: '2028-02-02',
    amountMinor: 500_000,
  });
});

test('joining-date cycle clamps February and recovers the original day in March', () => {
  const plan = billingPlan.parse({ ...base, kind: 'joining-month' });
  if (plan.kind === 'class-based') throw new Error('Expected monthly plan');
  expect(monthlyBillingPeriod(plan, 1).opensOn).toBe('2028-02-29');
  expect(monthlyBillingPeriod(plan, 2).opensOn).toBe('2028-03-31');
});

test('class periods are independent of input order and deduplicate one class', () => {
  const plan = billingPlan.parse({ ...base, kind: 'class-based', classesPerCycle: 2 });
  if (plan.kind !== 'class-based') throw new Error('Expected class plan');
  const first = { id: 'session1', on: '2028-02-01' };
  const second = { id: 'session2', on: '2028-02-14' };
  expect(classBillingPeriods(plan, [first, first])).toEqual([]);
  expect(classBillingPeriods(plan, [second, first, first])).toEqual([
    {
      key: 'example:class-based:session1',
      opensOn: first.on,
      closesOn: second.on,
      dueOn: '2028-02-16',
      amountMinor: 500_000,
      sessionIds: ['session1', 'session2'],
    },
  ]);
});

test('discounts, partial payments and advance balances use exact minor units', () => {
  expect(invoiceBalance(100_000, [5_001], [50_001])).toEqual({
    totalMinor: 94_999,
    paidMinor: 50_001,
    balanceMinor: 44_998,
    advanceMinor: 0,
  });
  expect(invoiceBalance(100_000, [], [100_001]).advanceMinor).toBe(1);
  expect(() => invoiceBalance(100_000, [], [Number.MAX_SAFE_INTEGER, 1])).toThrow(RangeError);
});

test('catch-up never reissues an invoiced class after an earlier class is backfilled', () => {
  const plan = billingPlan.parse({ ...base, kind: 'class-based', classesPerCycle: 2 });
  const first = { id: 'first', on: '2028-02-02' };
  const second = { id: 'second', on: '2028-02-03' };
  const through = '2028-02-20';
  const original = invoicesThrough('student', [plan], [], [first, second], through);
  expect(original).toHaveLength(1);
  expect(invoicesThrough('student', [plan], original, [first, second], through)).toEqual([]);
  const early = { id: 'early', on: '2028-02-01' };
  const late = { id: 'late', on: '2028-02-05' };
  expect(invoicesThrough('student', [plan], original, [early, first, second], through)).toEqual([]);
  expect(
    invoicesThrough('student', [plan], original, [early, first, second, late], through).map(
      (row) => row.sessionIds,
    ),
  ).toEqual([['early', 'late']]);
});

test('does not silently prorate an incomplete cycle when billing switches mid-month', () => {
  const first = billingPlan.parse({ ...base, startsOn: '2028-02-01', kind: 'calendar-month' });
  const next = billingPlan.parse({
    ...base,
    versionId: 'next',
    startsOn: '2028-03-15',
    kind: 'joining-month',
  });
  expect(
    invoicesThrough('student', [next, first], [], [], '2028-04-14').map(({ opensOn, closesOn }) => [
      opensOn,
      closesOn,
    ]),
  ).toEqual([
    ['2028-02-01', '2028-02-29'],
    ['2028-03-15', '2028-04-14'],
  ]);
});

test('skips fully paused months, including adjacent pauses, but never silently prorates', () => {
  const plan = billingPlan.parse({ ...base, startsOn: '2028-02-01', kind: 'calendar-month' });
  const first = {
    id: 'p1',
    studentId: 'student',
    startsOn: '2028-02-01',
    endsOn: '2028-02-15',
    reason: 'Break',
  };
  const second = { ...first, id: 'p2', startsOn: '2028-02-16', endsOn: '2028-02-29' };
  const partial = { ...first, id: 'p3', startsOn: '2028-03-01', endsOn: '2028-03-07' };
  expect(
    invoicesThrough('student', [plan], [], [], '2028-03-31', [second, first, partial]),
  ).toMatchObject([
    { opensOn: '2028-03-01', closesOn: '2028-03-31', amountMinor: base.amountMinor },
  ]);
  expect(invoicesThrough('other', [plan], [], [], '2028-03-31', [first, second])).toHaveLength(2);
});

test('pauses exclude completed classes during the pause and protect issued invoices', () => {
  const plan = billingPlan.parse({ ...base, kind: 'class-based', classesPerCycle: 2 });
  const pause = {
    id: 'p1',
    studentId: 'student',
    startsOn: '2028-02-03',
    endsOn: '2028-02-06',
    reason: 'Break',
  };
  const sessions = [
    { id: 'before', on: '2028-02-02' },
    { id: 'during', on: '2028-02-06' },
    { id: 'after', on: '2028-02-07' },
  ];
  const invoices = invoicesThrough('student', [plan], [], sessions, '2028-02-07', [pause]);
  expect(invoices.map((item) => item.sessionIds)).toEqual([['before', 'after']]);
  expect(nextBillingPause(pause, [pause], invoices)).toBeNull();
  expect(() => nextBillingPause({ ...pause, id: 'p2' }, [pause], invoices)).toThrow(
    /issued invoices/,
  );
  expect(() => nextBillingPause({ ...pause, endsOn: '2028-02-02' }, [], [])).toThrow();
});

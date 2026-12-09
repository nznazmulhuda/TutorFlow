import { expect, it } from 'vitest';
import {
  monthlyFinancialReport,
  monthlyFinanceCsv,
  outstandingByStudent,
} from './financial-report.ts';
import type { LedgerEvent } from './payment-ledger.ts';
import type { ExpenseEvent } from './expenses.ts';

const on = '2026-12-01';
const payment: LedgerEvent = {
  kind: 'payment',
  id: 'paid',
  studentId: 'a',
  on,
  amountMinor: 123456,
  method: 'Cash',
  allocations: [],
  note: '',
};
const expense: ExpenseEvent = {
  kind: 'expense',
  id: 'expense',
  category: 'travel',
  on,
  amountMinor: 1000,
  note: '',
};
it('counts an advance once and ignores allocations and invoice adjustments', () => {
  const result = monthlyFinancialReport(
    '2026-12',
    [
      payment,
      {
        kind: 'advance-allocation',
        id: 'allocation',
        studentId: 'a',
        on,
        paymentId: 'paid',
        invoiceKey: 'inv',
        amountMinor: 100000,
      },
      {
        kind: 'adjustment',
        id: 'debit',
        studentId: 'a',
        on,
        invoiceKey: 'inv',
        adjustmentType: 'debit',
        amountMinor: 900,
        reason: 'test',
      },
    ],
    [expense],
  );
  expect(result).toMatchObject({
    incomeMinor: 123456,
    expenseMinor: 1000,
    netMinor: 122456,
    students: [{ studentId: 'a', amountMinor: 123456 }],
  });
});
it('applies correction to its original month without touching another student with the same payment ID', () => {
  const payments: LedgerEvent[] = [
    payment,
    { ...payment, studentId: 'b', amountMinor: 800 },
    {
      kind: 'reversal',
      id: 'void',
      paymentId: 'paid',
      studentId: 'a',
      on: '2027-01-01',
      reason: 'test',
    },
  ];
  const expenses: ExpenseEvent[] = [
    expense,
    { kind: 'reversal', id: 'void', expenseId: 'expense', on: '2027-01-01', reason: 'test' },
  ];
  expect(monthlyFinancialReport('2026-12', payments, expenses)).toMatchObject({
    incomeMinor: 800,
    expenseMinor: 0,
    netMinor: 800,
  });
  expect(monthlyFinancialReport('2027-01', payments, expenses)).toMatchObject({
    incomeMinor: 0,
    expenseMinor: 0,
    netMinor: 0,
  });
});
it('keeps a negative net and rejects invalid month input', () => {
  expect(monthlyFinancialReport('2026-12', [], [expense]).netMinor).toBe(-1000);
  expect(() => monthlyFinancialReport('2026-13', [], [])).toThrow();
});

it('separates overdue, due today and upcoming issued balances', () => {
  expect(
    outstandingByStudent([
      { studentId: 'a', dueStatus: 'overdue', balanceMinor: 300 },
      { studentId: 'a', dueStatus: 'due', balanceMinor: 200 },
      { studentId: 'a', dueStatus: 'upcoming', balanceMinor: 100 },
      { studentId: 'b', dueStatus: 'settled', balanceMinor: 0 },
    ]),
  ).toEqual([
    { studentId: 'a', overdueMinor: 300, dueMinor: 200, upcomingMinor: 100, totalMinor: 600 },
  ]);
});

it('protects user-controlled spreadsheet names and preserves negative net totals', () => {
  const report = monthlyFinancialReport('2026-12', [{ ...payment, amountMinor: 50 }], [expense]);
  const csv = monthlyFinanceCsv('2026-12', report, new Map([['a', '  =1+1']]));
  expect(csv).toContain('"' + "'" + '  =1+1"');
  expect(csv).toContain('"Net received","BDT",-950');
});

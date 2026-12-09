import { encodeBillingCsv } from './billing-export.ts';
import { expenseCategories, type ExpenseEvent } from './expenses.ts';
import type { LedgerEvent } from './payment-ledger.ts';

export function validFinancialMonth(value: string) {
  return /^\d{4}-(0[1-9]|1[0-2])$/.test(value) && !value.startsWith('0000');
}

function exact(amount: bigint) {
  const limit = BigInt(Number.MAX_SAFE_INTEGER);
  if (amount < -limit || amount > limit)
    throw new RangeError('Report total outside the supported range.');
  return Number(amount);
}

export function monthlyFinancialReport(
  month: string,
  payments: readonly LedgerEvent[],
  expenses: readonly ExpenseEvent[],
) {
  if (!validFinancialMonth(month)) throw new RangeError('Choose a valid report month.');
  // Ledger reversals are corrections, not payments/refunds. They remove
  // the original entry from its own month, even if recorded later.
  const reversedPayments = new Set(
    payments.flatMap((row) =>
      row.kind === 'reversal' ? [row.studentId + ':' + row.paymentId] : [],
    ),
  );
  const reversedExpenses = new Set(
    expenses.flatMap((row) => (row.kind === 'reversal' ? [row.expenseId] : [])),
  );
  const byStudent = new Map<string, bigint>();
  const byCategory = new Map(expenseCategories.map((category) => [category, 0n]));
  let income = 0n;
  let expense = 0n;
  for (const row of payments) {
    if (
      row.kind !== 'payment' ||
      !row.on.startsWith(month + '-') ||
      reversedPayments.has(row.studentId + ':' + row.id)
    )
      continue;
    const amount = BigInt(row.amountMinor);
    income += amount;
    byStudent.set(row.studentId, (byStudent.get(row.studentId) ?? 0n) + amount);
  }
  for (const row of expenses) {
    if (row.kind !== 'expense' || !row.on.startsWith(month + '-') || reversedExpenses.has(row.id))
      continue;
    const amount = BigInt(row.amountMinor);
    expense += amount;
    byCategory.set(row.category, (byCategory.get(row.category) ?? 0n) + amount);
  }
  return {
    incomeMinor: exact(income),
    expenseMinor: exact(expense),
    netMinor: exact(income - expense),
    students: [...byStudent]
      .map(([studentId, amount]) => ({ studentId, amountMinor: exact(amount) }))
      .sort((a, b) => b.amountMinor - a.amountMinor || a.studentId.localeCompare(b.studentId)),
    categories: [...byCategory].map(([category, amount]) => ({
      category,
      amountMinor: exact(amount),
    })),
  };
}

export function outstandingByStudent(
  rows: readonly { studentId: string; dueStatus: string; balanceMinor: number }[],
) {
  const totals = new Map<string, { overdue: bigint; due: bigint; upcoming: bigint }>();
  for (const row of rows) {
    if (!Number.isSafeInteger(row.balanceMinor) || row.balanceMinor < 0)
      throw new RangeError('Invalid invoice balance.');
    if (!row.balanceMinor) continue;
    const value = totals.get(row.studentId) ?? { overdue: 0n, due: 0n, upcoming: 0n };
    if (row.dueStatus === 'overdue' || row.dueStatus === 'due' || row.dueStatus === 'upcoming')
      value[row.dueStatus] += BigInt(row.balanceMinor);
    else throw new Error('An open invoice has an unknown due status.');
    totals.set(row.studentId, value);
  }
  return [...totals]
    .map(([studentId, { overdue, due, upcoming }]) => ({
      studentId,
      overdueMinor: exact(overdue),
      dueMinor: exact(due),
      upcomingMinor: exact(upcoming),
      totalMinor: exact(overdue + due + upcoming),
    }))
    .sort(
      (a, b) =>
        b.overdueMinor - a.overdueMinor ||
        b.totalMinor - a.totalMinor ||
        a.studentId.localeCompare(b.studentId),
    );
}

export function monthlyFinanceCsv(
  month: string,
  report: ReturnType<typeof monthlyFinancialReport>,
  names: ReadonlyMap<string, string>,
) {
  if (!validFinancialMonth(month)) throw new RangeError('Choose a valid report month.');
  // Numeric cells preserve signed net totals. Text cells, including student names,
  // always go through spreadsheet formula protection.
  const rows: (string | number)[][] = [
    ['Month', 'Category', 'Label', 'Currency', 'Amount (minor units)'],
    [month, 'Summary', 'Payments received', 'BDT', report.incomeMinor],
    [month, 'Summary', 'Expenses recorded', 'BDT', report.expenseMinor],
    [month, 'Summary', 'Net received', 'BDT', report.netMinor],
  ];
  for (const item of report.students)
    rows.push([
      month,
      'Payment by student',
      names.get(item.studentId) ?? 'Former student',
      'BDT',
      item.amountMinor,
    ]);
  for (const item of report.categories)
    rows.push([month, 'Expense category', item.category, 'BDT', item.amountMinor]);
  return encodeBillingCsv(rows);
}

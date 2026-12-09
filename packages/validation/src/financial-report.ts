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

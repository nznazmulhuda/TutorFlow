import { expect, test } from 'vitest';
import { expenseTotals, nextExpense, type ExpenseInput } from './expenses.ts';

const today = '2026-12-10';
const travel = {
  kind: 'expense',
  id: 'travel1',
  on: '2026-12-08',
  category: 'travel',
  amountMinor: 25_011,
} satisfies ExpenseInput;
const printing = {
  kind: 'expense',
  id: 'print1',
  on: '2026-11-28',
  category: 'printing',
  amountMinor: 4_004,
} satisfies ExpenseInput;
const reversal = {
  kind: 'reversal',
  id: 'reverse1',
  on: today,
  expenseId: 'print1',
  reason: 'Incorrect entry',
} satisfies ExpenseInput;

test('validates exact positive amounts, dates, and duplicate expense commands', () => {
  const saved = nextExpense(travel, [], today)!;
  expect(nextExpense(travel, [saved], today)).toBeNull();
  expect(() => nextExpense({ ...travel, amountMinor: 25_012 }, [saved], today)).toThrow(
    /different/,
  );
  expect(() => nextExpense({ ...travel, amountMinor: 0 }, [], today)).toThrow();
  expect(() => nextExpense({ ...travel, on: '2026-12-11' }, [], today)).toThrow(/earlier/);
});

test('reversals correct the original month without deleting the original entry', () => {
  const entries = [nextExpense(travel, [], today)!, nextExpense(printing, [], today)!];
  const corrected = [...entries, nextExpense(reversal, entries, today)!];
  expect(expenseTotals(entries, '2026-11').totalMinor).toBe(4_004);
  expect(expenseTotals(corrected, '2026-11').totalMinor).toBe(0);
  expect(expenseTotals(corrected, '2026-12').totalMinor).toBe(25_011);
  expect(corrected[1]?.id).toBe(printing.id);
  expect(nextExpense(reversal, corrected, today)).toBeNull();
  expect(() => nextExpense({ ...reversal, id: 'another' }, corrected, today)).toThrow(/already/);
  expect(() => nextExpense({ ...reversal, on: '2026-11-01' }, entries, today)).toThrow(/before/);
});

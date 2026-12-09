import { z } from 'zod';
import { enrollmentDate, minorUnits } from './common.ts';

const key = z.string().regex(/^[A-Za-z0-9_-]{1,64}$/);
const base = { id: key, on: enrollmentDate };
export const expenseCategories = ['travel', 'materials', 'printing', 'other'] as const;

export const expenseEvent = z.discriminatedUnion('kind', [
  z.strictObject({
    ...base,
    kind: z.literal('expense'),
    category: z.enum(expenseCategories),
    amountMinor: minorUnits.refine((value) => value > 0),
    note: z.string().trim().max(500).default(''),
  }),
  z.strictObject({
    ...base,
    kind: z.literal('reversal'),
    expenseId: key,
    reason: z.string().trim().min(1).max(500),
  }),
]);

export type ExpenseInput = z.input<typeof expenseEvent>;
export type ExpenseEvent = z.output<typeof expenseEvent>;

export function expenseTotals(entries: readonly ExpenseEvent[], month: string) {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) throw new RangeError('Choose a valid expense month.');
  const reversed = new Set(
    entries.flatMap((entry) => (entry.kind === 'reversal' ? [entry.expenseId] : [])),
  );
  let sum = 0n;
  for (const entry of entries) {
    if (entry.kind === 'expense' && entry.on.startsWith(month + '-') && !reversed.has(entry.id))
      sum += BigInt(entry.amountMinor);
  }
  if (sum > BigInt(Number.MAX_SAFE_INTEGER))
    throw new RangeError('Expense total exceeds the supported range.');
  return { totalMinor: Number(sum), reversed };
}

export function nextExpense(input: ExpenseInput, entries: readonly ExpenseEvent[], today: string) {
  const event = expenseEvent.parse(input);
  enrollmentDate.parse(today);
  if (event.on > today) throw new Error('Use today or an earlier date.');
  const prior = entries.find((entry) => entry.id === event.id);
  if (prior) {
    if (JSON.stringify(prior) !== JSON.stringify(event))
      throw new Error('This request already has a different expense entry.');
    return null;
  }
  if (event.kind === 'reversal') {
    const target = entries.find(
      (entry) => entry.kind === 'expense' && entry.id === event.expenseId,
    );
    if (!target) throw new Error('No recorded expense matches this reversal.');
    if (event.on < target.on) throw new Error('Reversal cannot be dated before the expense.');
    if (entries.some((entry) => entry.kind === 'reversal' && entry.expenseId === event.expenseId)) {
      throw new Error('This expense has already been reversed.');
    }
  }
  expenseTotals([...entries, event], event.on.slice(0, 7));
  return event;
}

type NewExpense = Extract<ExpenseInput, { kind: 'expense' }>;
export type ExpenseCorrection = {
  id: string;
  originalId: string;
  reason: string;
  replacement: Pick<NewExpense, 'on' | 'category' | 'amountMinor' | 'note'>;
};

export function nextExpenseCorrection(
  input: ExpenseCorrection,
  entries: readonly ExpenseEvent[],
  today: string,
) {
  const reversal = nextExpense(
    {
      kind: 'reversal',
      id: input.id + '_undo',
      expenseId: input.originalId,
      on: today,
      reason: input.reason,
    },
    entries,
    today,
  );
  const replacement = nextExpense(
    {
      ...input.replacement,
      kind: 'expense',
      id: input.id + '_new',
    },
    reversal ? [...entries, reversal] : entries,
    today,
  );
  if (!reversal && !replacement) return null;
  if (!reversal || !replacement)
    throw new Error('This correction conflicts with existing history.');
  return [reversal, replacement] as const;
}

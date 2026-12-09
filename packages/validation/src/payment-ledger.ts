import { z } from 'zod';
import { enrollmentDate, minorUnits } from './common.ts';
import { invoiceBalance, type IssuedInvoice } from './billing.ts';

const key = z.string().regex(/^[A-Za-z0-9_-]{1,64}$/);
const positiveMinor = minorUnits.refine((value) => value > 0);
export const paymentMethods = ['Cash', 'bKash', 'Nagad', 'Bank Transfer', 'Other'] as const;
const base = { id: key, studentId: key, on: enrollmentDate };
export const ledgerCommand = z.discriminatedUnion('kind', [
  z.strictObject({
    ...base,
    kind: z.literal('payment'),
    amountMinor: positiveMinor,
    method: z.enum(paymentMethods),
    note: z.string().trim().max(500).default(''),
    allocations: z
      .array(
        z.strictObject({
          invoiceKey: z.string().min(1).max(210),
          amountMinor: positiveMinor,
        }),
      )
      .max(100)
      .default([]),
  }),
  z.strictObject({
    ...base,
    kind: z.literal('reversal'),
    paymentId: key,
    reason: z.string().trim().min(1).max(500),
  }),
]);
export type LedgerCommand = z.input<typeof ledgerCommand>;
export type LedgerEvent = z.output<typeof ledgerCommand>;

function exactAmount(amount: bigint): number {
  if (amount < 0n || amount > BigInt(Number.MAX_SAFE_INTEGER))
    throw new RangeError('Ledger total outside the supported range.');
  return Number(amount);
}

export function ledgerStatement(
  studentId: string,
  invoices: readonly IssuedInvoice[],
  events: readonly LedgerEvent[],
  today: string,
) {
  enrollmentDate.parse(today);
  const scoped = events.filter((event) => event.studentId === studentId);
  const reversed = new Set(
    scoped.flatMap((event) => (event.kind === 'reversal' ? [event.paymentId] : [])),
  );
  const allocated = new Map<string, bigint>();
  let unallocated = 0n;
  for (const event of scoped) {
    if (event.kind !== 'payment' || reversed.has(event.id)) continue;
    let distributed = 0n;
    for (const item of event.allocations) {
      const amount = BigInt(item.amountMinor);
      allocated.set(item.invoiceKey, (allocated.get(item.invoiceKey) ?? 0n) + amount);
      distributed += amount;
    }
    unallocated += BigInt(event.amountMinor) - distributed;
  }
  return {
    advanceMinor: exactAmount(unallocated),
    invoices: invoices
      .filter((invoice) => invoice.studentId === studentId)
      .map((invoice) => {
        const balance = invoiceBalance(
          invoice.amountMinor,
          [],
          [exactAmount(allocated.get(invoice.key) ?? 0n)],
        );
        return {
          ...invoice,
          ...balance,
          paymentStatus:
            balance.balanceMinor === 0 ? 'paid' : balance.paidMinor > 0 ? 'partial' : 'unpaid',
          dueStatus:
            balance.balanceMinor === 0
              ? 'settled'
              : invoice.dueOn < today
                ? 'overdue'
                : invoice.dueOn === today
                  ? 'due'
                  : 'upcoming',
        };
      }),
  };
}

export function nextLedgerEvent(
  input: LedgerCommand,
  invoices: readonly IssuedInvoice[],
  events: readonly LedgerEvent[],
): LedgerEvent | null {
  const event = ledgerCommand.parse(input);
  if (event.kind === 'payment')
    event.allocations.sort((a, b) =>
      a.invoiceKey < b.invoiceKey ? -1 : a.invoiceKey > b.invoiceKey ? 1 : 0,
    );
  const prior = events.find((entry) => entry.id === event.id);
  if (prior) {
    if (JSON.stringify(prior) !== JSON.stringify(event))
      throw new Error('This request already has a different ledger entry.');
    return null;
  }
  const studentEvents = events.filter((entry) => entry.studentId === event.studentId);
  if (event.kind === 'reversal') {
    const target = studentEvents.find(
      (entry) => entry.id === event.paymentId && entry.kind === 'payment',
    );
    if (!target) throw new Error('Payment is not available for this student.');
    if (event.on < target.on) throw new Error('Reversal cannot be dated before the payment.');
    if (
      studentEvents.some(
        (entry) => entry.kind === 'reversal' && entry.paymentId === event.paymentId,
      )
    ) {
      throw new Error('Payment was already reversed.');
    }
    return event;
  }
  const current = ledgerStatement(event.studentId, invoices, studentEvents, event.on);
  const remaining = new Map(current.invoices.map((invoice) => [invoice.key, invoice.balanceMinor]));
  const allocated = new Set<string>();
  let sum = 0n;
  for (const item of event.allocations) {
    if (allocated.has(item.invoiceKey)) throw new Error('Allocate to each invoice only once.');
    allocated.add(item.invoiceKey);
    const balance = remaining.get(item.invoiceKey);
    if (balance === undefined) throw new Error('Invoice is not available for this student.');
    if (item.amountMinor > balance)
      throw new Error('Allocation exceeds the outstanding invoice balance.');
    sum += BigInt(item.amountMinor);
  }
  if (sum > BigInt(event.amountMinor)) throw new Error('Allocation exceeds the payment amount.');
  exactAmount(BigInt(current.advanceMinor) + BigInt(event.amountMinor) - sum);
  return event;
}

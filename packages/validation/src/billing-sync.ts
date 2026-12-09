import { atomicPushRows, exceedsAtomicPushRows } from './atomic-sync-limits.ts';
import { z } from 'zod';
import { billingPause, billingPlan, issuedInvoice } from './billing.ts';
import { expenseEvent } from './expenses.ts';
import { ledgerCommand } from './payment-ledger.ts';
import { syncCursor, syncRecordId } from './sync.ts';

export const billingSyncCollections = [
  'local_billing_plans',
  'local_billing_pauses',
  'local_billing_invoices',
  'local_payment_ledger',
] as const;
export type BillingSyncCollection = (typeof billingSyncCollections)[number];
function withoutClientMetadata(value: unknown) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return value;
  const clean = { ...value };
  Reflect.deleteProperty(clean, '_status');
  Reflect.deleteProperty(clean, '_changed');
  return clean;
}
const raw = z.preprocess(
  withoutClientMetadata,
  z.strictObject({
    // Invoice and pause IDs are composed from a student ID and their business keys.
    id: z
      .string()
      .max(280)
      .regex(/^[A-Za-z0-9_:-]+$/),
    student_id: syncRecordId,
    snapshot: z.string().max(30000),
  }),
);
export type BillingWire = z.output<typeof raw>;

export function parseBillingSyncRow(collection: BillingSyncCollection, value: unknown) {
  const parsed = raw.safeParse(value);
  if (!parsed.success) return null;
  const wire = parsed.data;
  function finish<T>(value: T, key: string) {
    return { key, value, wire: { ...wire, snapshot: JSON.stringify(value) } };
  }
  try {
    const body: unknown = JSON.parse(wire.snapshot);
    if (collection === 'local_billing_plans') {
      const id = syncRecordId.safeParse(wire.id);
      const plan = billingPlan.safeParse(body);
      return id.success && plan.success
        ? { collection, ...finish(plan.data, plan.data.versionId) }
        : null;
    }
    if (collection === 'local_billing_pauses') {
      const pause = billingPause.safeParse(body);
      if (
        !pause.success ||
        wire.student_id !== pause.data.studentId ||
        wire.id !== 'pause:' + wire.student_id + ':' + pause.data.id
      )
        return null;
      return { collection, ...finish(pause.data, pause.data.id) };
    }
    if (collection === 'local_payment_ledger') {
      const parsedEvent = ledgerCommand.safeParse(body);
      if (!parsedEvent.success) return null;
      const event = parsedEvent.data;
      if (
        wire.student_id !== event.studentId ||
        wire.id !== 'ledger:' + wire.student_id + ':' + event.id
      )
        return null;
      if (event.kind === 'payment')
        event.allocations.sort((a, b) =>
          a.invoiceKey < b.invoiceKey ? -1 : a.invoiceKey > b.invoiceKey ? 1 : 0,
        );
      return { collection, ...finish(event, event.id) };
    }
    const invoice = issuedInvoice.safeParse(body);
    if (
      !invoice.success ||
      wire.student_id !== invoice.data.studentId ||
      wire.id !== wire.student_id + ':' + invoice.data.key
    )
      return null;
    return { collection, ...finish(invoice.data, invoice.data.key) };
  } catch {
    return null;
  }
}

const rawExpense = z.preprocess(
  withoutClientMetadata,
  z.strictObject({
    id: z.string().max(72),
    snapshot: z.string().max(4096),
  }),
);
export type ExpenseWire = z.output<typeof rawExpense>;
export function parseExpenseSyncRow(value: unknown) {
  const parsed = rawExpense.safeParse(value);
  if (!parsed.success) return null;
  try {
    const event = expenseEvent.safeParse(JSON.parse(parsed.data.snapshot));
    if (!event.success || parsed.data.id !== 'expense:' + event.data.id) return null;
    return {
      event: event.data,
      wire: { id: parsed.data.id, snapshot: JSON.stringify(event.data) },
    };
  } catch {
    return null;
  }
}
const expenseChanges = z.strictObject({
  created: z.array(rawExpense).max(atomicPushRows),
  updated: z.tuple([]),
  deleted: z.tuple([]),
});
const changes = z.strictObject({
  created: z.array(raw).max(atomicPushRows),
  updated: z.tuple([]),
  deleted: z.tuple([]),
});
const push = z.strictObject({
  lastPulledAt: syncCursor.min(1),
  changes: z.strictObject({
    local_billing_plans: changes,
    local_billing_pauses: changes,
    local_billing_invoices: changes,
    local_payment_ledger: changes.optional(),
    local_tutor_expenses: expenseChanges.optional(),
  }),
});
export function parseBillingSyncPush(value: unknown) {
  const parsed = push.safeParse(value);
  if (!parsed.success || exceedsAtomicPushRows(parsed.data.changes)) return null;
  const rows = [];
  for (const collection of billingSyncCollections) {
    const ids = new Set<string>();
    for (const item of parsed.data.changes[collection]?.created ?? []) {
      const valid = parseBillingSyncRow(collection, item);
      if (!valid || ids.has(item.id)) return null;
      ids.add(item.id);
      rows.push(valid);
    }
  }
  const expenses = [];
  const expenseIds = new Set<string>();
  for (const entry of parsed.data.changes.local_tutor_expenses?.created ?? []) {
    const valid = parseExpenseSyncRow(entry);
    if (!valid || expenseIds.has(entry.id)) return null;
    expenseIds.add(entry.id);
    expenses.push(valid);
  }
  return { lastPulledAt: parsed.data.lastPulledAt, rows, expenses };
}

export const billingPullQuery = z.strictObject({
  schemaVersion: z.literal('4'),
  lastPulledAt: z
    .string()
    .max(16)
    .regex(/^[0-9]+$/)
    .transform(Number)
    .pipe(syncCursor)
    .optional(),
});

function pullChanges<T extends z.ZodType>(schema: T) {
  return z.strictObject({ created: z.array(schema), updated: z.tuple([]), deleted: z.tuple([]) });
}
const pull = z.strictObject({
  timestamp: syncCursor.min(1),
  changes: z.strictObject({
    local_billing_plans: pullChanges(raw),
    local_billing_pauses: pullChanges(raw),
    local_billing_invoices: pullChanges(raw),
    local_payment_ledger: pullChanges(raw),
    local_tutor_expenses: pullChanges(rawExpense),
  }),
});
export function parseBillingPullResult(value: unknown) {
  const parsed = pull.safeParse(value);
  if (!parsed.success) return null;
  const { timestamp, changes } = parsed.data;
  for (const table of billingSyncCollections) {
    const ids = new Set<string>();
    const normalized: BillingWire[] = [];
    for (const row of changes[table].created) {
      const decoded = parseBillingSyncRow(table, row);
      if (!decoded || ids.has(row.id)) return null;
      ids.add(row.id);
      normalized.push(decoded.wire);
    }
    changes[table].created = normalized;
  }
  const expenseIds = new Set<string>();
  const expenses: ExpenseWire[] = [];
  for (const row of changes.local_tutor_expenses.created) {
    const decoded = parseExpenseSyncRow(row);
    if (!decoded || expenseIds.has(row.id)) return null;
    expenseIds.add(row.id);
    expenses.push(decoded.wire);
  }
  changes.local_tutor_expenses.created = expenses;
  return { timestamp, changes };
}

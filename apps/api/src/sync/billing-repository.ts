import { createHash } from 'node:crypto';
import { sql } from 'drizzle-orm';
import {
  billingSyncCollections,
  createWallClock,
  invoicesThrough,
  countsAsClass,
  ledgerStatement,
  nextBillingPause,
  nextLedgerEvent,
  parseAttendanceRow,
  parseBillingSyncPush,
  parseBillingSyncRow,
  type BillingPause,
  type BillingPlan,
  type BillingWire,
  type IssuedInvoice,
  type LedgerEvent,
} from '@tutorflow/validation';
import {
  lockClock,
  positiveRevision,
  recordVersion,
  SyncConflict,
  versionFor,
  type SyncConnection,
} from './repository.ts';

import { pullExpenses, pushExpenses } from './billing-expenses.ts';

type Entry = NonNullable<ReturnType<typeof parseBillingSyncRow>>;
const changes = () => ({
  created: [] as BillingWire[],
  updated: [] as BillingWire[],
  deleted: [] as string[],
});
const exact = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

function decode(row: Record<string, unknown>) {
  const collection = billingSyncCollections.find((name) => name === row.collection);
  const parsed =
    collection &&
    parseBillingSyncRow(collection, {
      id: row.id,
      student_id: row.student_id,
      snapshot: JSON.stringify(row.snapshot),
    });
  if (!parsed) throw new Error('BILLING_STORAGE_INVALID');
  return parsed;
}
function scoped() {
  return {
    plans: [] as BillingPlan[],
    pauses: [] as BillingPause[],
    invoices: [] as IssuedInvoice[],
    ledger: [] as LedgerEvent[],
  };
}
function remember(book: ReturnType<typeof scoped>, row: Entry) {
  if (row.collection === 'local_billing_plans') book.plans.push(row.value);
  else if (row.collection === 'local_billing_pauses') book.pauses.push(row.value);
  else if (row.collection === 'local_billing_invoices') book.invoices.push(row.value);
  else book.ledger.push(row.value);
}
function sortKey(row: Entry) {
  if (row.collection === 'local_billing_invoices') return row.value.closesOn;
  // Preserve the client's append order for payments and dependent operations.
  if (row.collection === 'local_payment_ledger') return '';
  return row.value.startsOn;
}

function orderedBatch(rows: readonly Entry[]) {
  const sorted = [...rows].sort(
    (a, b) =>
      billingSyncCollections.indexOf(a.collection) - billingSyncCollections.indexOf(b.collection) ||
      sortKey(a).localeCompare(sortKey(b)),
  );
  const payments = new Map<string, Entry>();
  const allocations = new Map<string, Entry[]>();
  const sourceKey = (student: string, id: string) => student + ':' + id;
  for (const record of sorted) {
    if (record.collection !== 'local_payment_ledger') continue;
    const event = record.value;
    if (event.kind === 'payment') payments.set(sourceKey(event.studentId, event.id), record);
    if (event.kind === 'advance-allocation') {
      const key = sourceKey(event.studentId, event.paymentId);
      const group = allocations.get(key) ?? [];
      group.push(record);
      allocations.set(key, group);
    }
  }
  const visited = new Set<Entry>();
  const ordered: Entry[] = [];
  function visit(record: Entry) {
    if (visited.has(record)) return;
    visited.add(record);
    if (record.collection === 'local_payment_ledger') {
      const event = record.value;
      if (event.kind === 'advance-allocation' || event.kind === 'reversal') {
        const key = sourceKey(event.studentId, event.paymentId);
        const payment = payments.get(key);
        if (payment) visit(payment);
        if (event.kind === 'reversal')
          for (const allocation of allocations.get(key) ?? []) visit(allocation);
      }
    }
    ordered.push(record);
  }
  for (const record of sorted) visit(record);
  return ordered;
}

export function createBillingSyncRepository(connection: SyncConnection, now = Date.now) {
  return {
    pull(tutor: string, after: number) {
      return connection.transaction(async (query) => {
        const timestamp = await lockClock(query, tutor);
        if (timestamp < after) throw new SyncConflict('CURSOR_AHEAD_OF_SERVER');
        const changesByTable = {
          local_billing_plans: changes(),
          local_billing_invoices: changes(),
          local_billing_pauses: changes(),
          local_payment_ledger: changes(),
        };
        const { rows } = await query(sql`
          SELECT item.collection, item.id, item.student_id, item.snapshot
          FROM sync_record_versions version JOIN billing_sync_entries item
            ON item.tutor_id = version.tutor_id AND item.collection = version.collection AND item.id = version.record_id
          WHERE version.tutor_id = ${tutor} AND version.revision > ${after}
            AND version.revision <= ${timestamp} AND NOT version.deleted
          ORDER BY version.revision, item.position, item.id
        `);
        for (const row of rows) {
          const clean = decode(row);
          changesByTable[clean.collection].created.push(clean.wire);
        }
        return {
          timestamp,
          changes: {
            ...changesByTable,
            local_tutor_expenses: await pullExpenses(query, tutor, after, timestamp),
          },
        };
      });
    },
    async push(tutor: string, value: unknown) {
      const batch = parseBillingSyncPush(value);
      if (!batch) throw new SyncConflict('SYNC_INPUT_INVALID');
      const hash = createHash('sha256')
        .update(JSON.stringify(['billing', batch]))
        .digest('hex');
      return connection.transaction(async (query) => {
        const timestamp = await lockClock(query, tutor);
        if (timestamp < batch.lastPulledAt) throw new SyncConflict('CURSOR_AHEAD_OF_SERVER');
        if (
          (
            await query(
              sql`SELECT 1 FROM sync_receipts WHERE tutor_id = ${tutor} AND hash = ${hash}`,
            )
          ).rows.length
        )
          return;
        const revision = positiveRevision(timestamp + 1);
        const today = createWallClock('Asia/Dhaka').dateAt(now());
        const impacted = new Map<string, ReturnType<typeof scoped>>();
        const byId = new Map<string, Entry>();
        const byBusiness = new Set<string>();
        const wireId = (row: Entry) => row.collection + ':' + row.wire.id;
        const identity = (row: Entry) => row.collection + ':' + row.wire.student_id + ':' + row.key;
        let position = 0;
        for (const student of new Set(batch.rows.map((row) => row.wire.student_id))) {
          impacted.set(student, scoped());
          const { rows } = await query(sql`
            SELECT collection, id, student_id, snapshot FROM billing_sync_entries
            WHERE tutor_id = ${tutor} AND student_id = ${student}
          `);
          for (const row of rows) {
            const clean = decode(row);
            byId.set(wireId(clean), clean);
            byBusiness.add(identity(clean));
            remember(impacted.get(student)!, clean);
          }
        }
        const sessions = new Map<
          string,
          Array<{ id: string; on: string; enrollmentId?: string }>
        >();
        // Process plan, pause, invoice and ledger dependencies before the independent expense stream.
        for (const entry of orderedBatch(batch.rows)) {
          const { wire, collection } = entry;
          const prior = byId.get(wireId(entry));
          if (prior) {
            if (!exact(prior.wire, wire)) throw new SyncConflict('BILLING_RECORD_IMMUTABLE');
            continue;
          }
          if (byBusiness.has(identity(entry))) throw new SyncConflict('BILLING_DUPLICATE_KEY');
          const version = await versionFor(query, tutor, collection, wire.id);
          if (version) throw new SyncConflict('BILLING_RECORD_IMMUTABLE');
          const book = impacted.get(wire.student_id)!;
          if (collection === 'local_billing_plans') {
            const same = book.plans.filter(
              (other) => other.enrollmentId === entry.value.enrollmentId,
            );
            const versions = new Set(same.map((other) => other.versionId));
            if (
              same.some((other) => other.startsOn >= entry.value.startsOn) ||
              book.invoices.some(
                (invoice) =>
                  versions.has(invoice.versionId) && invoice.closesOn >= entry.value.startsOn,
              )
            )
              throw new SyncConflict('BILLING_PLAN_DATE_CONFLICT');
          } else if (collection === 'local_billing_pauses') {
            try {
              nextBillingPause(entry.value, book.pauses, book.invoices);
            } catch {
              throw new SyncConflict('BILLING_PAUSE_CONFLICT');
            }
          } else if (collection === 'local_payment_ledger') {
            if (entry.value.on > today) throw new SyncConflict('BILLING_LEDGER_DATE_INVALID');
            try {
              const event = nextLedgerEvent(entry.value, book.invoices, book.ledger);
              if (!event || !exact(event, entry.value)) throw new Error('Ledger entry mismatch');
              ledgerStatement(wire.student_id, book.invoices, [...book.ledger, event], today);
            } catch {
              throw new SyncConflict('BILLING_LEDGER_CONFLICT');
            }
          } else {
            const candidate = entry.value;
            if (candidate.closesOn > today) throw new SyncConflict('BILLING_FUTURE_INVOICE');
            if (!sessions.has(wire.student_id)) {
              const { rows } = await query(sql`
                SELECT child.wire, schedule.rule FROM schedule_occurrence_sync_entries child
                JOIN weekly_schedule_sync_entries schedule
                  ON schedule.tutor_id = child.tutor_id AND schedule.id = child.schedule_id
                WHERE child.tutor_id = ${tutor} AND schedule.student_id = ${wire.student_id}
                  AND child.collection = 'class_attendance'
              `);
              sessions.set(
                wire.student_id,
                rows.flatMap((row) => {
                  const item = parseAttendanceRow(row.wire);
                  if (!item) throw new Error('BILLING_ATTENDANCE_STORAGE_INVALID');
                  const snapshot = item.snapshot;
                  const enrollmentId = (row.rule as { enrollmentId?: string }).enrollmentId;
                  return countsAsClass(snapshot.outcome)
                    ? [
                        {
                          id:
                            snapshot.scheduleId +
                            '_' +
                            (snapshot.originalLocalDate ?? snapshot.localDate),
                          on: snapshot.localDate,
                          ...(enrollmentId ? { enrollmentId } : {}),
                        },
                      ]
                    : [];
                }),
              );
            }
            try {
              const plan = book.plans.find((item) => item.versionId === candidate.versionId);
              const chosen = new Set(candidate.sessionIds);
              const issued = invoicesThrough(
                wire.student_id,
                book.plans,
                book.invoices,
                // An invoice keeps the classes it was issued for, even when an earlier class
                // is recorded afterwards. Each one must still be a saved, unbilled class.
                sessions
                  .get(wire.student_id)!
                  .filter((row) => chosen.has(row.id))
                  .map((row) => ({
                    ...row,
                    enrollmentId: row.enrollmentId ?? plan?.enrollmentId,
                  })),
                candidate.closesOn,
                book.pauses,
              ).find((invoice) => invoice.key === candidate.key);
              if (!issued || !exact(issued, candidate)) throw new Error('Invoice mismatch');
            } catch {
              throw new SyncConflict('BILLING_INVOICE_NOT_DERIVED');
            }
          }
          position += 1;
          await query(sql`
            INSERT INTO billing_sync_entries (tutor_id, collection, id, student_id, business_key, position, snapshot)
            VALUES (${tutor}, ${collection}, ${wire.id}, ${wire.student_id}, ${entry.key}, ${position}, ${wire.snapshot}::jsonb)
          `);
          await recordVersion(query, tutor, collection, wire.id, revision, false, version);
          byId.set(wireId(entry), entry);
          byBusiness.add(identity(entry));
          remember(book, entry);
        }
        position = await pushExpenses(query, tutor, batch.expenses, revision, today, position);
        if (position)
          await query(sql`UPDATE sync_clocks SET revision = ${revision} WHERE tutor_id = ${tutor}`);
        await query(sql`INSERT INTO sync_receipts (tutor_id, hash) VALUES (${tutor}, ${hash})`);
      });
    },
  };
}

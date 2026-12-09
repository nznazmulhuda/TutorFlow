import { sql } from 'drizzle-orm';
import {
  nextExpense,
  nextExpenseCorrection,
  parseExpenseSyncRow,
  type ExpenseWire,
} from '@tutorflow/validation';
import { recordVersion, SyncConflict, versionFor, type Query } from './repository.ts';

type Expense = NonNullable<ReturnType<typeof parseExpenseSyncRow>>;
const table = 'local_tutor_expenses';
const storageId = (id: string) => 'expense:' + id;
const same = (a: Expense, b: Expense) => a.wire.snapshot === b.wire.snapshot;

function decode(row: Record<string, unknown>) {
  const result = parseExpenseSyncRow({ id: row.id, snapshot: JSON.stringify(row.snapshot) });
  if (!result) throw new Error('EXPENSE_STORAGE_INVALID');
  return result;
}
export async function pullExpenses(query: Query, tutor: string, after: number, until: number) {
  const rows = await query(sql`
    SELECT item.id, item.snapshot FROM sync_record_versions v
    JOIN billing_expense_sync_entries item ON item.tutor_id = v.tutor_id AND item.id = v.record_id
    WHERE v.tutor_id = ${tutor} AND v.collection = ${table} AND v.revision > ${after}
      AND v.revision <= ${until} AND NOT v.deleted
    ORDER BY v.revision, item.position, item.id
  `);
  return {
    created: rows.rows.map((row) => decode(row).wire),
    updated: [] as ExpenseWire[],
    deleted: [] as string[],
  };
}

export async function pushExpenses(
  query: Query,
  tutor: string,
  input: readonly Expense[],
  revision: number,
  today: string,
  position: number,
) {
  if (!input.length) return position;
  const existing = await query(sql`
    SELECT id, snapshot FROM billing_expense_sync_entries WHERE tutor_id = ${tutor}
  `);
  const history = new Map(
    existing.rows.map((raw) => {
      const row = decode(raw);
      return [row.event.id, row] as const;
    }),
  );
  const pending = new Map<string, Expense>();
  for (const row of input) {
    const prior = history.get(row.event.id);
    if (prior && !same(prior, row)) throw new SyncConflict('EXPENSE_IMMUTABLE');
    if (!prior) pending.set(row.event.id, row);
  }
  async function save(row: Expense) {
    const old = await versionFor(query, tutor, table, row.wire.id);
    if (old) throw new SyncConflict('EXPENSE_IMMUTABLE');
    const reversalOf = row.event.kind === 'reversal' ? storageId(row.event.expenseId) : null;
    position += 1;
    await query(sql`
      INSERT INTO billing_expense_sync_entries (tutor_id, id, position, reversal_of, snapshot)
      VALUES (${tutor}, ${row.wire.id}, ${position}, ${reversalOf}, ${row.wire.snapshot}::jsonb)
    `);
    await recordVersion(query, tutor, table, row.wire.id, revision, false, old);
    history.set(row.event.id, row);
    pending.delete(row.event.id);
  }
  while (pending.size) {
    const start = pending.size;
    for (const [id, row] of pending) {
      const correction = /^(.*)_(undo|new)$/.exec(id);
      if (correction) {
        const prefix = correction[1];
        const undo = pending.get(prefix + '_undo');
        const replacement = pending.get(prefix + '_new');
        if (undo?.event.kind !== 'reversal' || replacement?.event.kind !== 'expense')
          throw new SyncConflict('EXPENSE_CORRECTION_INCOMPLETE');
        if (!history.has(undo.event.expenseId)) continue;
        try {
          const { on, category, amountMinor, note } = replacement.event;
          // Offline corrections can be old. Both timestamps must still be valid on the server.
          if (undo.event.on > today) throw new Error('Future correction');
          const result = nextExpenseCorrection(
            {
              id: prefix!,
              originalId: undo.event.expenseId,
              reason: undo.event.reason,
              replacement: { on, category, amountMinor, note },
            },
            [...history.values()].map(({ event }) => event),
            undo.event.on,
          );
          if (
            !result ||
            JSON.stringify(result[0]) !== undo.wire.snapshot ||
            JSON.stringify(result[1]) !== replacement.wire.snapshot
          )
            throw new Error('Correction mismatch');
        } catch {
          throw new SyncConflict('EXPENSE_CORRECTION_CONFLICT');
        }
        await save(undo);
        await save(replacement);
      } else {
        if (row.event.kind === 'reversal' && !history.has(row.event.expenseId)) continue;
        try {
          if (
            !nextExpense(
              row.event,
              [...history.values()].map(({ event }) => event),
              today,
            )
          )
            throw new Error('Unexpected duplicate');
        } catch {
          throw new SyncConflict('EXPENSE_CONFLICT');
        }
        await save(row);
      }
    }
    if (pending.size === start) throw new SyncConflict('EXPENSE_SOURCE_UNAVAILABLE');
  }
  return position;
}

import type { Database } from '@nozbe/watermelondb';
import type { SyncDatabaseChangeSet, SyncTableChangeSet } from '@nozbe/watermelondb/sync';
import {
  billingSyncCollections,
  parseAttendanceRow,
  parseBillingSyncRow,
  parseExpenseSyncRow,
  parseReplacementRow,
  parseWeeklyScheduleRow,
} from '@tutorflow/validation';
import { SyncRequestError } from './transport.ts';

export class LocalSyncConflict extends SyncRequestError {
  constructor() {
    super(409, 'A different record already exists on this device.');
  }
}

type Identity = { id: string; key: string; canonical: string };
function identity(table: string, value: unknown): Identity | null {
  if (table === 'weekly_schedules') {
    const parsed = parseWeeklyScheduleRow(value);
    return parsed
      ? {
          id: parsed.wire.id,
          key: parsed.wire.id,
          // Another device may only have shortened the routine.
          canonical: JSON.stringify({ ...parsed.rule, endsOn: null }),
        }
      : null;
  }
  if (table === 'class_attendance' || table === 'class_replacements') {
    const parsed =
      table === 'class_attendance' ? parseAttendanceRow(value) : parseReplacementRow(value);
    return parsed
      ? {
          id: parsed.wire.id,
          key: parsed.wire.occurrence_key,
          canonical: JSON.stringify(parsed.wire),
        }
      : null;
  }
  if (table === 'local_tutor_expenses') {
    const parsed = parseExpenseSyncRow(value);
    if (!parsed) return null;
    return {
      id: parsed.wire.id,
      key: parsed.event.kind === 'reversal' ? 'reverse:' + parsed.event.expenseId : parsed.event.id,
      canonical: JSON.stringify(parsed.wire),
    };
  }
  const name = billingSyncCollections.find((item) => item === table);
  const parsed = name && parseBillingSyncRow(name, value);
  if (!parsed) return null;
  const key =
    parsed.collection === 'local_payment_ledger' && parsed.value.kind === 'reversal'
      ? 'reverse:' + parsed.value.paymentId
      : parsed.key;
  return {
    id: parsed.wire.id,
    key: parsed.wire.student_id + ':' + key,
    canonical: JSON.stringify(parsed.wire),
  };
}

export async function protectLocalRows(database: Database, changes: SyncDatabaseChangeSet) {
  const tables = changes as Record<string, SyncTableChangeSet>;
  for (const [table, change] of Object.entries(tables)) {
    if (!change.created.length) continue;
    const local = await database.get(table).query().fetch();
    const byId = new Map<string, Identity | null>();
    const byKey = new Map<string, Identity[]>();
    for (const row of local) {
      const parsed = identity(table, row._raw);
      byId.set(row.id, parsed);
      if (!parsed) continue;
      const records = byKey.get(parsed.key) ?? [];
      records.push(parsed);
      byKey.set(parsed.key, records);
    }
    for (const row of change.created) {
      const incoming = identity(table, row);
      if (!incoming) throw new LocalSyncConflict();
      if (byId.has(incoming.id) && byId.get(incoming.id)?.canonical !== incoming.canonical)
        throw new LocalSyncConflict();
      if (byKey.get(incoming.key)?.some((other) => other.id !== incoming.id))
        throw new LocalSyncConflict();
      byId.set(incoming.id, incoming);
      byKey.set(incoming.key, [incoming]);
    }
  }

  // A finalized original class and a replacement for it cannot coexist.
  const remoteAttendance = tables.class_attendance?.created ?? [];
  const remoteMoves = tables.class_replacements?.created ?? [];
  if (!remoteAttendance.length && !remoteMoves.length) return;
  const attendance = (await database.get('class_attendance').query().fetch()).map(
    (row) => row._raw,
  );
  const moves = (await database.get('class_replacements').query().fetch()).map((row) => row._raw);
  const check = (attendanceRows: readonly unknown[], replacementRows: readonly unknown[]) => {
    const lookup = new Map(
      replacementRows.flatMap((raw) => {
        const parsed = parseReplacementRow(raw);
        return parsed
          ? [[parsed.wire.occurrence_key, parsed.details.replacement.startsAt] as const]
          : [];
      }),
    );
    for (const raw of attendanceRows) {
      const parsed = parseAttendanceRow(raw);
      if (!parsed) continue;
      const movedAt = lookup.get(parsed.wire.occurrence_key);
      if (
        movedAt !== undefined &&
        (!parsed.snapshot.originalLocalDate || parsed.snapshot.startsAt !== movedAt)
      )
        throw new LocalSyncConflict();
    }
  };
  check(remoteAttendance, [...moves, ...remoteMoves]);
  check(attendance, remoteMoves);
}

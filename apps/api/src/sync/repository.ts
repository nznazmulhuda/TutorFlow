import { createHash } from 'node:crypto';
import { sql, type SQL } from 'drizzle-orm';
import {
  syncCollections,
  type GuardianLinkWire,
  type GuardianWire,
  type StudentWire,
  type SyncPush,
} from '@tutorflow/validation';

type Collection = (typeof syncCollections)[number];
type Row = Record<string, unknown>;
export type Query = (statement: SQL) => PromiseLike<{ rows: Row[] }>;
export type SyncConnection = {
  transaction<T>(run: (query: Query) => Promise<T>): Promise<T>;
};
type Changes = Record<Collection, { created: Row[]; updated: Row[]; deleted: string[] }>;
export type SyncRepository = ReturnType<typeof createSyncRepository>;

export class SyncConflict extends Error {}

export type Version = { revision: number; createdRevision: number; deleted: boolean };

const tables = {
  students: sql`students`,
  guardians: sql`guardians`,
  student_guardians: sql`student_guardians`,
} as const;

export function positiveRevision(value: unknown) {
  const revision = Number(value);
  if (!Number.isSafeInteger(revision) || revision < 1) throw new Error('INVALID_SYNC_REVISION');
  return revision;
}

export async function lockClock(query: Query, tutor: string) {
  await query(sql`INSERT INTO sync_clocks (tutor_id) VALUES (${tutor}) ON CONFLICT DO NOTHING`);
  const clock = await query(
    sql`SELECT revision FROM sync_clocks WHERE tutor_id = ${tutor} FOR UPDATE`,
  );
  return positiveRevision(clock.rows[0]?.revision);
}

export async function versionFor(
  query: Query,
  tutor: string,
  collection: string,
  id: string,
): Promise<Version | null> {
  const { rows } = await query(sql`
    SELECT revision, created_revision, deleted FROM sync_record_versions
    WHERE tutor_id = ${tutor} AND collection = ${collection} AND record_id = ${id}
  `);
  if (!rows[0]) return null;
  return {
    revision: positiveRevision(rows[0].revision),
    createdRevision: positiveRevision(rows[0].created_revision),
    deleted: rows[0].deleted === true,
  };
}

export async function recordVersion(
  query: Query,
  tutor: string,
  collection: string,
  id: string,
  revision: number,
  deleted: boolean,
  previous: Version | null,
) {
  await query(sql`
    INSERT INTO sync_record_versions (tutor_id, collection, record_id, created_revision, revision, deleted)
    VALUES (${tutor}, ${collection}, ${id}, ${previous?.createdRevision ?? revision}, ${revision}, ${deleted})
    ON CONFLICT (tutor_id, collection, record_id) DO UPDATE
    SET revision = EXCLUDED.revision, deleted = EXCLUDED.deleted
  `);
}

async function writeStudent(query: Query, tutor: string, row: StudentWire) {
  await query(sql`
    INSERT INTO students (
      tutor_id, id, full_name, phone, institution, grade, address, enrollment_date, monthly_fee_minor, notes, status
    ) VALUES (
      ${tutor}, ${row.id}, ${row.full_name}, ${row.phone}, ${row.institution}, ${row.grade}, ${row.address},
      ${row.enrollment_date}, ${row.monthly_fee_minor}, ${row.notes}, ${row.status}
    )
    ON CONFLICT (tutor_id, id) DO UPDATE SET
      full_name = EXCLUDED.full_name, phone = EXCLUDED.phone, institution = EXCLUDED.institution,
      grade = EXCLUDED.grade, address = EXCLUDED.address, enrollment_date = EXCLUDED.enrollment_date,
      monthly_fee_minor = EXCLUDED.monthly_fee_minor, notes = EXCLUDED.notes, status = EXCLUDED.status, updated_at = NOW()
  `);
}

async function writeGuardian(query: Query, tutor: string, row: GuardianWire) {
  await query(sql`
    INSERT INTO guardians (tutor_id, id, full_name, phone) VALUES (${tutor}, ${row.id}, ${row.full_name}, ${row.phone})
    ON CONFLICT (tutor_id, id) DO UPDATE
    SET full_name = EXCLUDED.full_name, phone = EXCLUDED.phone, updated_at = NOW()
  `);
}

async function writeLink(query: Query, tutor: string, row: GuardianLinkWire) {
  await query(sql`
    INSERT INTO student_guardians (tutor_id, id, student_id, guardian_id, relationship)
    VALUES (${tutor}, ${row.id}, ${row.student_id}, ${row.guardian_id}, ${row.relationship})
    ON CONFLICT (tutor_id, id) DO UPDATE SET student_id = EXCLUDED.student_id,
      guardian_id = EXCLUDED.guardian_id, relationship = EXCLUDED.relationship, updated_at = NOW()
  `);
}

function emptyChanges(): Changes {
  return {
    students: { created: [], updated: [], deleted: [] },
    guardians: { created: [], updated: [], deleted: [] },
    student_guardians: { created: [], updated: [], deleted: [] },
  };
}

export function createSyncRepository(connection: SyncConnection) {
  return {
    pull(tutor: string, after: number, fullCollections: readonly Collection[] = []) {
      return connection.transaction(async (query) => {
        const revision = await lockClock(query, tutor);
        if (after > revision) throw new SyncConflict('CURSOR_AHEAD_OF_SERVER');
        const changes = emptyChanges();
        for (const collection of syncCollections) {
          const full = after === 0 || fullCollections.includes(collection);
          const table = tables[collection];
          const { rows } = await query(sql`
            SELECT v.record_id, v.created_revision, v.deleted, to_jsonb(entity) - 'tutor_id' - 'updated_at' AS record
            FROM sync_record_versions v
            LEFT JOIN ${table} entity ON entity.tutor_id = v.tutor_id AND entity.id = v.record_id
            WHERE v.tutor_id = ${tutor} AND v.collection = ${collection}
              AND v.revision > ${full ? 0 : after} AND v.revision <= ${revision}
            ORDER BY v.revision, v.record_id
          `);
          for (const row of rows) {
            if (row.deleted === true) {
              if (!full) changes[collection].deleted.push(String(row.record_id));
              continue;
            }
            if (!row.record || typeof row.record !== 'object' || Array.isArray(row.record)) {
              throw new Error('SYNC_RECORD_MISSING');
            }
            const key =
              full || positiveRevision(row.created_revision) > after ? 'created' : 'updated';
            changes[collection][key].push(row.record as Row);
          }
        }
        return { timestamp: revision, changes };
      });
    },
    push(tutor: string, batch: SyncPush) {
      const hash = createHash('sha256').update(JSON.stringify(batch)).digest('hex');
      return connection.transaction(async (query) => {
        const current = await lockClock(query, tutor);
        if (batch.lastPulledAt > current) throw new SyncConflict('CURSOR_AHEAD_OF_SERVER');
        const receipt = await query(sql`
          SELECT 1 FROM sync_receipts WHERE tutor_id = ${tutor} AND hash = ${hash}
        `);
        if (receipt.rows.length) return;

        const revision = positiveRevision(current + 1);
        let changed = false;
        async function mutate<T extends { id: string }>(
          collection: Collection,
          rows: T[],
          write: (query: Query, tutor: string, row: T) => Promise<void>,
        ) {
          for (const row of rows) {
            const previous = await versionFor(query, tutor, collection, row.id);
            if (previous?.deleted || (previous && previous.revision > batch.lastPulledAt)) {
              throw new SyncConflict('RECORD_CONFLICT');
            }
            if (previous) {
              const { rows: equal } = await query(sql`
                SELECT 1 FROM ${tables[collection]} entity
                WHERE entity.tutor_id = ${tutor} AND entity.id = ${row.id}
                  AND to_jsonb(entity) - 'tutor_id' - 'updated_at' = ${JSON.stringify(row)}::jsonb
              `);
              if (equal.length) continue;
            }
            await write(query, tutor, row);
            await recordVersion(query, tutor, collection, row.id, revision, false, previous);
            changed = true;
          }
        }
        const combined = <T>(group: { created: T[]; updated: T[] }) => [
          ...group.created,
          ...group.updated,
        ];

        await mutate('students', combined(batch.changes.students), writeStudent);
        await mutate('guardians', combined(batch.changes.guardians), writeGuardian);
        await mutate('student_guardians', combined(batch.changes.student_guardians), writeLink);

        // Remove children before parents so a valid aggregate deletion is atomic.
        for (const collection of [...syncCollections].reverse()) {
          for (const id of batch.changes[collection].deleted) {
            const previous = await versionFor(query, tutor, collection, id);
            if (previous && previous.revision > batch.lastPulledAt)
              throw new SyncConflict('RECORD_CONFLICT');
            if (!previous || previous.deleted) continue;
            await query(
              sql`DELETE FROM ${tables[collection]} WHERE tutor_id = ${tutor} AND id = ${id}`,
            );
            await recordVersion(query, tutor, collection, id, revision, true, previous);
            changed = true;
          }
        }

        if (changed) {
          await query(sql`UPDATE sync_clocks SET revision = ${revision} WHERE tutor_id = ${tutor}`);
        }
        await query(sql`INSERT INTO sync_receipts (tutor_id, hash) VALUES (${tutor}, ${hash})`);
      });
    },
  };
}

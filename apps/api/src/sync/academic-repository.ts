import { createHash } from 'node:crypto';
import { sql } from 'drizzle-orm';
import {
  parseAcademicRow,
  type AcademicCollection,
  type AcademicPullResult,
  type AcademicPush,
} from '@tutorflow/validation';
import {
  lockClock,
  positiveRevision,
  recordVersion,
  SyncConflict,
  versionFor,
  type SyncConnection,
} from './repository.ts';

function canUpdate(collection: AcademicCollection, before: string, after: string) {
  const prior = JSON.parse(before) as Record<string, unknown>;
  const next = JSON.parse(after) as Record<string, unknown>;
  const change = collection === 'local_exams' ? 'result' : 'status';
  if (collection === 'local_homework') {
    const stages = ['assigned', 'submitted', 'reviewed'];
    if (stages.indexOf(String(next.status)) < stages.indexOf(String(prior.status))) return false;
  }
  delete prior[change];
  delete next[change];
  return JSON.stringify(prior) === JSON.stringify(next);
}

export type AcademicSyncRepository = ReturnType<typeof createAcademicSyncRepository>;
export function createAcademicSyncRepository(connection: SyncConnection) {
  return {
    pull(
      tutor: string,
      collection: AcademicCollection,
      after: number,
    ): Promise<AcademicPullResult> {
      return connection.transaction(async (query) => {
        const timestamp = await lockClock(query, tutor);
        if (after > timestamp) throw new SyncConflict('CURSOR_AHEAD_OF_SERVER');
        const result: AcademicPullResult = {
          timestamp,
          changes: { created: [], updated: [], deleted: [] },
        };
        const { rows } = await query(sql`
          SELECT v.record_id, v.created_revision, v.deleted, entity.student_id, entity.snapshot
          FROM sync_record_versions v
          LEFT JOIN academic_sync_entries entity ON entity.tutor_id = v.tutor_id
            AND entity.collection = v.collection AND entity.id = v.record_id
          WHERE v.tutor_id = ${tutor} AND v.collection = ${collection}
            AND v.revision > ${after} AND v.revision <= ${timestamp}
          ORDER BY v.revision, v.record_id
        `);
        for (const row of rows) {
          if (row.deleted === true) {
            if (after) result.changes.deleted.push(String(row.record_id));
            continue;
          }
          const parsed = parseAcademicRow(collection, {
            id: row.record_id,
            student_id: row.student_id,
            snapshot: JSON.stringify(row.snapshot),
          });
          if (!parsed) throw new Error('ACADEMIC_RECORD_MISSING');
          result.changes[
            positiveRevision(row.created_revision) > after ? 'created' : 'updated'
          ].push(parsed);
        }
        return result;
      });
    },
    push(tutor: string, collection: AcademicCollection, batch: AcademicPush) {
      const hash = createHash('sha256')
        .update(JSON.stringify([collection, batch]))
        .digest('hex');
      return connection.transaction(async (query) => {
        const now = await lockClock(query, tutor);
        if (batch.lastPulledAt > now) throw new SyncConflict('CURSOR_AHEAD_OF_SERVER');
        const receipt = await query(
          sql`SELECT 1 FROM sync_receipts WHERE tutor_id = ${tutor} AND hash = ${hash}`,
        );
        if (receipt.rows.length) return;
        const revision = positiveRevision(now + 1);
        let changed = false;
        for (const item of [...batch.changes.created, ...batch.changes.updated]) {
          const previous = await versionFor(query, tutor, collection, item.id);
          if (previous?.deleted || (previous && previous.revision > batch.lastPulledAt))
            throw new SyncConflict('RECORD_CONFLICT');
          const stored = await query(sql`
            SELECT student_id, snapshot FROM academic_sync_entries
            WHERE tutor_id = ${tutor} AND collection = ${collection} AND id = ${item.id}
          `);
          if (stored.rows.length) {
            const old = stored.rows[0]!;
            const canonical = parseAcademicRow(collection, {
              id: item.id,
              student_id: old.student_id,
              snapshot: JSON.stringify(old.snapshot),
            });
            if (
              !canonical ||
              item.student_id !== canonical.student_id ||
              !canUpdate(collection, canonical.snapshot, item.snapshot)
            )
              throw new SyncConflict('ACADEMIC_UPDATE_NOT_ALLOWED');
            if (canonical.snapshot === item.snapshot) continue;
          }
          await query(sql`
            INSERT INTO academic_sync_entries (tutor_id, collection, id, student_id, snapshot)
              VALUES (${tutor}, ${collection}, ${item.id}, ${item.student_id}, ${item.snapshot}::jsonb)
            ON CONFLICT (tutor_id, collection, id) DO UPDATE SET snapshot = EXCLUDED.snapshot
          `);
          await recordVersion(query, tutor, collection, item.id, revision, false, previous);
          changed = true;
        }
        for (const id of batch.changes.deleted) {
          const previous = await versionFor(query, tutor, collection, id);
          if (previous && previous.revision > batch.lastPulledAt)
            throw new SyncConflict('RECORD_CONFLICT');
          if (!previous || previous.deleted) continue;
          await query(
            sql`DELETE FROM academic_sync_entries WHERE tutor_id = ${tutor} AND collection = ${collection} AND id = ${id}`,
          );
          await recordVersion(query, tutor, collection, id, revision, true, previous);
          changed = true;
        }
        if (changed)
          await query(sql`UPDATE sync_clocks SET revision = ${revision} WHERE tutor_id = ${tutor}`);
        await query(sql`INSERT INTO sync_receipts (tutor_id, hash) VALUES (${tutor}, ${hash})`);
      });
    },
  };
}

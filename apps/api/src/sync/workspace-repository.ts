import { createHash } from 'node:crypto';
import { sql } from 'drizzle-orm';
import {
  parseWorkspacePush,
  parseWorkspaceRow,
  workspaceSyncCollections,
  type WorkspaceChanges,
} from '@tutorflow/validation';
import {
  lockClock,
  positiveRevision,
  recordVersion,
  SyncConflict,
  versionFor,
  type SyncConnection,
} from './repository.ts';

const emptyChanges = (): WorkspaceChanges => ({
  batches: { created: [], updated: [], deleted: [] },
  batch_members: { created: [], updated: [], deleted: [] },
  teacher_details: { created: [], updated: [], deleted: [] },
});

/** Batches, their members and the teacher's own details. These rows can be edited. */
export function createWorkspaceSyncRepository(connection: SyncConnection) {
  return {
    pull(tutor: string, after: number) {
      return connection.transaction(async (query) => {
        const timestamp = await lockClock(query, tutor);
        if (after > timestamp) throw new SyncConflict('CURSOR_AHEAD_OF_SERVER');
        const changes = emptyChanges();
        const { rows } = await query(sql`
          SELECT v.collection, v.record_id, v.created_revision, v.deleted, item.snapshot
          FROM sync_record_versions v LEFT JOIN workspace_sync_entries item
            ON item.tutor_id = v.tutor_id AND item.collection = v.collection AND item.id = v.record_id
          WHERE v.tutor_id = ${tutor} AND v.revision > ${after} AND v.revision <= ${timestamp}
            AND v.collection IN ('batches', 'batch_members', 'teacher_details')
          ORDER BY v.revision, v.record_id
        `);
        for (const row of rows) {
          const collection = workspaceSyncCollections.find((name) => name === row.collection)!;
          if (row.deleted === true) {
            if (after) changes[collection].deleted.push(String(row.record_id));
            continue;
          }
          const wire = parseWorkspaceRow(collection, {
            id: row.record_id,
            snapshot: JSON.stringify(row.snapshot),
          });
          if (!wire) throw new Error('WORKSPACE_STORAGE_INVALID');
          const kind = positiveRevision(row.created_revision) > after ? 'created' : 'updated';
          changes[collection][kind].push(wire);
        }
        return { timestamp, changes };
      });
    },
    async push(tutor: string, value: unknown) {
      const batch = parseWorkspacePush(value);
      if (!batch) throw new SyncConflict('SYNC_INPUT_INVALID');
      const hash = createHash('sha256')
        .update(JSON.stringify(['workspace', batch]))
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
        for (const collection of workspaceSyncCollections) {
          const { created, updated, deleted } = batch.changes[collection];
          for (const item of [...created, ...updated]) {
            const previous = await versionFor(query, tutor, collection, item.id);
            const stored = await query(sql`
              SELECT snapshot FROM workspace_sync_entries
              WHERE tutor_id = ${tutor} AND collection = ${collection} AND id = ${item.id}
            `);
            const known =
              stored.rows[0] &&
              parseWorkspaceRow(collection, {
                id: item.id,
                snapshot: JSON.stringify(stored.rows[0].snapshot),
              });
            if (known?.snapshot === item.snapshot) continue;
            // Someone else's newer edit is pulled and merged on the device first.
            if (previous?.deleted || (previous && previous.revision > batch.lastPulledAt))
              throw new SyncConflict('RECORD_CONFLICT');
            await query(sql`
              INSERT INTO workspace_sync_entries (tutor_id, collection, id, snapshot)
              VALUES (${tutor}, ${collection}, ${item.id}, ${item.snapshot}::jsonb)
              ON CONFLICT (tutor_id, collection, id) DO UPDATE SET snapshot = EXCLUDED.snapshot
            `);
            await recordVersion(query, tutor, collection, item.id, revision, false, previous);
            changed = true;
          }
          for (const id of deleted) {
            const previous = await versionFor(query, tutor, collection, id);
            if (previous && previous.revision > batch.lastPulledAt)
              throw new SyncConflict('RECORD_CONFLICT');
            if (!previous || previous.deleted) continue;
            await query(sql`
              DELETE FROM workspace_sync_entries
              WHERE tutor_id = ${tutor} AND collection = ${collection} AND id = ${id}
            `);
            await recordVersion(query, tutor, collection, id, revision, true, previous);
            changed = true;
          }
        }
        if (changed)
          await query(sql`UPDATE sync_clocks SET revision = ${revision} WHERE tutor_id = ${tutor}`);
        await query(sql`INSERT INTO sync_receipts (tutor_id, hash) VALUES (${tutor}, ${hash})`);
      });
    },
  };
}

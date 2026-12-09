import { createHash } from 'node:crypto';
import { sql } from 'drizzle-orm';
import {
  parseWeeklySchedulePush,
  parseWeeklyScheduleRow,
  weeklyDhakaRulesOverlap,
  type WeeklyScheduleWire,
} from '@tutorflow/validation';
import {
  lockClock,
  positiveRevision,
  recordVersion,
  SyncConflict,
  versionFor,
  type SyncConnection,
} from './repository.ts';

const collection = 'weekly_schedules';
function parseStored(row: Record<string, unknown>) {
  const parsed = parseWeeklyScheduleRow({
    id: row.id,
    student_id: row.student_id,
    timezone: row.timezone,
    rule: JSON.stringify(row.rule),
  });
  if (!parsed) throw new Error('WEEKLY_SCHEDULE_STORAGE_INVALID');
  return parsed;
}

// No HTTP/mobile rollout until attendance and replacements can share this aggregate checkpoint.
export function createWeeklyScheduleSyncRepository(connection: SyncConnection) {
  return {
    pull(tutor: string, after: number) {
      return connection.transaction(async (query) => {
        const timestamp = await lockClock(query, tutor);
        if (after > timestamp) throw new SyncConflict('CURSOR_AHEAD_OF_SERVER');
        const { rows } = await query(sql`
          SELECT item.id, item.student_id, item.timezone, item.rule
            FROM sync_record_versions v JOIN weekly_schedule_sync_entries item
              ON item.tutor_id = v.tutor_id AND item.id = v.record_id
           WHERE v.tutor_id = ${tutor} AND v.collection = ${collection}
             AND v.revision > ${after} AND v.revision <= ${timestamp} AND NOT v.deleted
           ORDER BY v.revision, v.record_id
        `);
        return {
          timestamp,
          changes: {
            weekly_schedules: {
              created: rows.map((row) => parseStored(row).wire),
              updated: [] as WeeklyScheduleWire[],
              deleted: [] as string[],
            },
          },
        };
      });
    },
    async push(tutor: string, payload: unknown) {
      const batch = parseWeeklySchedulePush(payload);
      if (!batch) throw new SyncConflict('SYNC_INPUT_INVALID');
      if (batch.changes.deleted.length) throw new SyncConflict('SCHEDULE_DELETE_NOT_ALLOWED');
      const hash = createHash('sha256')
        .update(JSON.stringify([collection, batch]))
        .digest('hex');
      return connection.transaction(async (query) => {
        const timestamp = await lockClock(query, tutor);
        if (batch.lastPulledAt > timestamp) throw new SyncConflict('CURSOR_AHEAD_OF_SERVER');
        if (
          (
            await query(sql`
          SELECT 1 FROM sync_receipts WHERE tutor_id = ${tutor} AND hash = ${hash}
        `)
          ).rows.length
        )
          return;
        const { rows } = await query(sql`
          SELECT id, student_id, timezone, rule FROM weekly_schedule_sync_entries WHERE tutor_id = ${tutor}
        `);
        const known = new Map(
          rows.map((row) => {
            const parsed = parseStored(row);
            return [parsed.wire.id, parsed] as const;
          }),
        );
        const revision = positiveRevision(timestamp + 1);
        let changed = false;
        for (const item of [...batch.changes.created, ...batch.changes.updated]) {
          const next = parseWeeklyScheduleRow(item)!;
          const prior = known.get(item.id);
          if (prior) {
            if (prior.wire.rule !== item.rule || prior.wire.student_id !== item.student_id)
              throw new SyncConflict('SCHEDULE_RULE_IMMUTABLE');
            continue;
          }
          const version = await versionFor(query, tutor, collection, item.id);
          if (version || batch.changes.updated.some(({ id }) => id === item.id))
            throw new SyncConflict('SCHEDULE_ORIGIN_MISSING');
          if ([...known.values()].some(({ rule }) => weeklyDhakaRulesOverlap(rule, next.rule)))
            throw new SyncConflict('SCHEDULE_OVERLAP');
          await query(sql`
            INSERT INTO weekly_schedule_sync_entries (tutor_id, id, student_id, timezone, rule)
              VALUES (${tutor}, ${item.id}, ${item.student_id}, ${item.timezone}, ${item.rule}::jsonb)
          `);
          await recordVersion(query, tutor, collection, item.id, revision, false, version);
          known.set(item.id, next);
          changed = true;
        }
        if (changed)
          await query(sql`UPDATE sync_clocks SET revision = ${revision} WHERE tutor_id = ${tutor}`);
        await query(sql`INSERT INTO sync_receipts (tutor_id, hash) VALUES (${tutor}, ${hash})`);
      });
    },
  };
}

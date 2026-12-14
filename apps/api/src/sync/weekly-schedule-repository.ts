import { createHash } from 'node:crypto';
import { sql } from 'drizzle-orm';
import {
  parseAttendanceRow,
  parseReplacementRow,
  parseWeeklySchedulePush,
  parseWeeklyScheduleRow,
  weeklyDhakaRulesOverlap,
  type WeeklyScheduleWire,
  type SchedulingChild,
} from '@tutorflow/validation';
import {
  lockClock,
  positiveRevision,
  recordVersion,
  SyncConflict,
  versionFor,
  type SyncConnection,
} from './repository.ts';

import {
  validateAttendance,
  validateReplacement,
  validateReplacementConflicts,
} from './schedule-occurrences.ts';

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

// All three collections share one transaction and cursor; HTTP and client rollout are separate.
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
        const children = await query(sql`
          SELECT item.collection, item.wire FROM sync_record_versions v JOIN schedule_occurrence_sync_entries item
            ON item.tutor_id = v.tutor_id AND item.id = v.record_id AND item.collection = v.collection
          WHERE v.tutor_id = ${tutor} AND v.revision > ${after} AND v.revision <= ${timestamp} AND NOT v.deleted
          ORDER BY v.revision, v.record_id
        `);
        const childRows = <T>(
          name: SchedulingChild,
          parse: (wire: unknown) => { wire: T } | null,
        ) => ({
          created: children.rows
            .filter((row) => row.collection === name)
            .map((row) => {
              const parsed = parse(row.wire);
              if (!parsed) throw new Error('OCCURRENCE_STORAGE_INVALID');
              return parsed.wire;
            }),
          updated: [] as T[],
          deleted: [] as string[],
        });
        return {
          timestamp,
          changes: {
            class_replacements: childRows('class_replacements', parseReplacementRow),
            class_attendance: childRows('class_attendance', parseAttendanceRow),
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
      if (
        batch.changes.deleted.length ||
        batch.replacements.deleted.length ||
        batch.attendance.deleted.length
      )
        throw new SyncConflict('SCHEDULE_DELETE_NOT_ALLOWED');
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
            if (prior.wire.student_id !== item.student_id)
              throw new SyncConflict('SCHEDULE_RULE_IMMUTABLE');
            if (prior.wire.rule === item.rule) continue;
            // A stopped tuition may bring the last date closer; nothing else can change.
            const { endsOn: before, ...kept } = prior.rule;
            const { endsOn: after, ...sent } = next.rule;
            if (
              JSON.stringify(kept) !== JSON.stringify(sent) ||
              !after ||
              (before && after > before)
            )
              throw new SyncConflict('SCHEDULE_RULE_IMMUTABLE');
            await query(sql`
              UPDATE weekly_schedule_sync_entries SET rule = ${item.rule}::jsonb
               WHERE tutor_id = ${tutor} AND id = ${item.id}
            `);
            const stored = await versionFor(query, tutor, collection, item.id);
            await recordVersion(query, tutor, collection, item.id, revision, false, stored);
            known.set(item.id, next);
            changed = true;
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
        const ruleMap = new Map([...known].map(([id, entry]) => [id, entry.rule]));
        const stored = await query(sql`
          SELECT id, collection, occurrence_key, wire FROM schedule_occurrence_sync_entries WHERE tutor_id = ${tutor}
        `);
        const moves = new Map<string, NonNullable<ReturnType<typeof parseReplacementRow>>>();
        const results = new Map<string, NonNullable<ReturnType<typeof parseAttendanceRow>>>();
        for (const row of stored.rows) {
          if (row.collection === 'class_replacements') {
            const parsed = parseReplacementRow(row.wire);
            if (!parsed) throw new Error('OCCURRENCE_STORAGE_INVALID');
            moves.set(parsed.wire.occurrence_key, parsed);
          } else {
            const parsed = parseAttendanceRow(row.wire);
            if (!parsed) throw new Error('OCCURRENCE_STORAGE_INVALID');
            results.set(parsed.wire.occurrence_key, parsed);
          }
        }
        async function saveChild(
          name: SchedulingChild,
          scheduleId: string,
          wire: { id: string; occurrence_key: string },
        ) {
          const previous = await versionFor(query, tutor, name, wire.id);
          if (previous) throw new SyncConflict('OCCURRENCE_ID_CONFLICT');
          await query(sql`
            INSERT INTO schedule_occurrence_sync_entries (tutor_id, collection, id, schedule_id, occurrence_key, wire)
            VALUES (${tutor}, ${name}, ${wire.id}, ${scheduleId}, ${wire.occurrence_key}, ${JSON.stringify(wire)}::jsonb)
          `);
          await recordVersion(query, tutor, name, wire.id, revision, false, previous);
          changed = true;
        }
        for (const wire of [...batch.replacements.created, ...batch.replacements.updated]) {
          const prior = moves.get(wire.occurrence_key);
          if (prior && prior.wire.id === wire.id && prior.wire.details === wire.details) continue;
          if (
            prior ||
            results.has(wire.occurrence_key) ||
            batch.replacements.updated.some(({ id }) => id === wire.id)
          )
            throw new SyncConflict('REPLACEMENT_ALREADY_FINALIZED');
          const parsed = parseReplacementRow(wire)!;
          validateReplacement(ruleMap, parsed);
          await saveChild('class_replacements', parsed.details.scheduleId, wire);
          moves.set(wire.occurrence_key, parsed);
        }
        for (const wire of [...batch.attendance.created, ...batch.attendance.updated]) {
          const prior = results.get(wire.occurrence_key);
          if (prior && prior.wire.id === wire.id && prior.wire.snapshot === wire.snapshot) continue;
          if (prior || batch.attendance.updated.some(({ id }) => id === wire.id))
            throw new SyncConflict('ATTENDANCE_ALREADY_FINALIZED');
          const parsed = parseAttendanceRow(wire)!;
          validateAttendance(ruleMap, moves, parsed, Date.now());
          await saveChild('class_attendance', parsed.snapshot.scheduleId, wire);
          results.set(wire.occurrence_key, parsed);
        }
        if (changed) validateReplacementConflicts(ruleMap, moves, results);
        if (changed)
          await query(sql`UPDATE sync_clocks SET revision = ${revision} WHERE tutor_id = ${tutor}`);
        await query(sql`INSERT INTO sync_receipts (tutor_id, hash) VALUES (${tutor}, ${hash})`);
      });
    },
  };
}

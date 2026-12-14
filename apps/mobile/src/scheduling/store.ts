import { hasUnsyncedChanges } from '@nozbe/watermelondb/sync';
import { appSchema, Database, Model, Q, tableSchema } from '@nozbe/watermelondb';
import { createTable, schemaMigrations } from '@nozbe/watermelondb/Schema/migrations';
import { auditedStoreSync } from '../sync/audited-store';
import type { SyncTransport } from '../sync/transport';
import { workspaceAdapter } from '../db/workspace-adapter';
import {
  addCalendarDays,
  attendanceInput,
  canRecordAttendance,
  classSnapshot,
  createWallClock,
  occurrencesConflict,
  replacementInput,
  replacementOccurrence,
  sharesBatch,
  weeklyOccurrences,
  weeklyScheduleInput,
  type AttendanceInput,
  type ClassOccurrence,
  type ClassSnapshot,
  type ReplacementInput,
  type WeeklySchedule,
} from '@tutorflow/validation';

export type LocalReplacement = {
  scheduleId: string;
  original: ClassOccurrence;
  replacement: ClassOccurrence;
  startTime: string;
  kind: 'rescheduled' | 'makeup';
};

export type LocalSchedule = WeeklySchedule & { id: string; timezone: string };

const attendanceTable = tableSchema({
  name: 'class_attendance',
  columns: [
    { name: 'occurrence_key', type: 'string', isIndexed: true },
    { name: 'starts_at', type: 'number', isIndexed: true },
    { name: 'snapshot', type: 'string' },
  ],
});

const replacementTable = tableSchema({
  name: 'class_replacements',
  columns: [
    { name: 'occurrence_key', type: 'string', isIndexed: true },
    { name: 'details', type: 'string' },
  ],
});

const schema = appSchema({
  version: 3,
  tables: [
    tableSchema({
      name: 'weekly_schedules',
      columns: [
        { name: 'student_id', type: 'string', isIndexed: true },
        { name: 'timezone', type: 'string' },
        { name: 'rule', type: 'string' },
      ],
    }),
    attendanceTable,
    replacementTable,
  ],
});

const migrations = schemaMigrations({
  migrations: [
    {
      toVersion: 2,
      steps: [createTable({ name: attendanceTable.name, columns: attendanceTable.columnArray })],
    },
    {
      toVersion: 3,
      steps: [createTable({ name: replacementTable.name, columns: replacementTable.columnArray })],
    },
  ],
});

class ReplacementRecord extends Model {
  static table = 'class_replacements';
  read(): LocalReplacement {
    return JSON.parse(String(this._getRaw('details'))) as LocalReplacement;
  }
  write(key: string, details: LocalReplacement) {
    this._setRaw('occurrence_key', key);
    this._setRaw('details', JSON.stringify(details));
  }
}

class AttendanceRecord extends Model {
  static table = 'class_attendance';
  read(): ClassSnapshot {
    return classSnapshot.parse(JSON.parse(String(this._getRaw('snapshot'))));
  }
  write(key: string, snapshot: ClassSnapshot) {
    this._setRaw('occurrence_key', key);
    this._setRaw('starts_at', snapshot.startsAt);
    this._setRaw('snapshot', JSON.stringify(snapshot));
  }
}

class ScheduleRecord extends Model {
  static table = 'weekly_schedules';

  toSchedule(): LocalSchedule {
    const timezone = String(this._getRaw('timezone'));
    return {
      ...weeklyScheduleInput.parse({
        ...JSON.parse(String(this._getRaw('rule'))),
        studentId: this._getRaw('student_id'),
      }),
      id: this.id,
      timezone,
    };
  }

  writeRule({ studentId, ...rule }: WeeklySchedule, timezone: string) {
    this._setRaw('student_id', studentId);
    this._setRaw('timezone', timezone);
    this._setRaw('rule', JSON.stringify(rule));
  }
}

// Separate local schedules from the three student tables that already sync.
// The student workspace owns the same exclusive browser lease for both stores.
export function createScheduleStore(name: string, reportIssue: (message: string) => void) {
  let issue: string | undefined;
  const fail = (reason: string) => {
    issue = reason;
    reportIssue(reason);
  };
  const db = new Database({
    adapter: workspaceAdapter({
      dbName: name + '-schedules',
      schema,
      migrations,
      onSetUpError: () => fail('Schedules could not open. Reload TutorFlow and try again.'),
      onQuotaExceededError: () =>
        fail('Browser storage is full. Recent schedules may not be saved.'),
      extraIncrementalIDBOptions: {
        onDidOverwrite: () => fail('Schedules changed in another tab. Reload before editing.'),
        onversionchange: () => fail('Schedule storage was updated. Reload before editing.'),
      },
    }),
    modelClasses: [ScheduleRecord, AttendanceRecord, ReplacementRecord],
  });
  const records = db.get<ScheduleRecord>('weekly_schedules');

  const attendance = db.get<AttendanceRecord>('class_attendance');
  const replacements = db.get<ReplacementRecord>('class_replacements');
  const keyOf = (scheduleId: string, date: string) => scheduleId + ':' + date;

  async function readReplacements() {
    return (await replacements.query().fetch()).map((row) => row.read());
  }

  async function assertFree(values: WeeklySchedule, timezone: string) {
    if (issue) throw new Error(issue);
    const input = weeklyScheduleInput.parse(values);
    const from = input.startsOn;
    // Include neighboring calendar days to detect an overlap across midnight.
    const until = addCalendarDays(from, 55);
    const proposed = weeklyOccurrences(input, from, until, timezone);
    if (proposed.ambiguousDates.length)
      throw new Error('This start time is ambiguous during a clock change. Choose another time.');
    if (!proposed.occurrences.length)
      throw new Error('There is no class on the selected weekdays within the date range.');
    const clock = createWallClock(timezone);
    const moves = await readReplacements();
    const moved = new Set(moves.map((item) => keyOf(item.scheduleId, item.original.localDate)));
    const results = (await attendance.query().fetch()).map((row) => row.read());
    const cancelled = new Set(
      results
        .filter((item) => item.outcome.status === 'cancelled')
        .map((item) => keyOf(item.scheduleId, item.originalLocalDate ?? item.localDate)),
    );
    const rules = (await records.query().fetch()).map((row) => row.toSchedule());
    for (const rule of rules) {
      if (sharesBatch(rule, input)) continue;
      const overlaps = weeklyOccurrences(
        rule,
        addCalendarDays(from, -2),
        addCalendarDays(until, 2),
        rule.timezone,
      ).occurrences.some((existing) => {
        const key = keyOf(rule.id, existing.localDate);
        return (
          !moved.has(key) &&
          !cancelled.has(key) &&
          proposed.occurrences.some((slot) => occurrencesConflict(existing, slot))
        );
      });
      if (overlaps) throw new Error('This time overlaps ' + rule.title + ' or its travel buffer.');
    }
    for (const item of moves) {
      if (item.replacement.busyUntil <= Date.now()) continue;
      if (cancelled.has(keyOf(item.scheduleId, item.original.localDate))) continue;
      const owner = rules.find((rule) => rule.id === item.scheduleId);
      if (owner && sharesBatch(owner, input)) continue;
      const date = clock.dateAt(item.replacement.startsAt);
      const nearby = weeklyOccurrences(
        input,
        addCalendarDays(date, -1),
        addCalendarDays(date, 1),
        timezone,
      );
      if (nearby.occurrences.some((part) => occurrencesConflict(part, item.replacement)))
        throw new Error('This class overlaps a replacement class or its travel buffer.');
    }
  }

  const audited = auditedStoreSync(db);
  return {
    hasPendingChanges() {
      if (issue) throw new Error(issue);
      return hasUnsyncedChanges({ database: db });
    },
    synchronize(transport: SyncTransport) {
      if (issue) throw new Error(issue);
      return audited.synchronize(transport);
    },
    listReplacements: readReplacements,
    onReminderInputsChanged(listener: () => void) {
      return db.experimentalSubscribe(
        [ScheduleRecord.table, ReplacementRecord.table, AttendanceRecord.table],
        listener,
      );
    },
    async move(scheduleId: string, date: string, input: ReplacementInput) {
      const parsed = replacementInput.parse(input);
      return audited.write(async () => {
        if (issue) throw new Error(issue);
        const rule = (await records.find(scheduleId)).toSchedule();
        const original = weeklyOccurrences(rule, date, date, rule.timezone).occurrences[0];
        if (!original) throw new Error('No scheduled class on this date.');
        const key = keyOf(scheduleId, date);
        const [prior, existingMoves] = await Promise.all([
          attendance.query(Q.where('occurrence_key', key)).fetchCount(),
          readReplacements(),
        ]);
        if (prior) throw new Error('A saved class result cannot be moved.');
        const moved = new Set(
          existingMoves.map((item) => keyOf(item.scheduleId, item.original.localDate)),
        );
        if (moved.has(key)) throw new Error('This class already has a replacement.');
        const slot = replacementOccurrence(parsed, rule, rule.timezone);
        if (!slot) throw new Error('That time is ambiguous because the clocks change.');
        const now = Date.now();
        const today = createWallClock(rule.timezone).dateAt(now);
        if (parsed.localDate < today || slot.startsAt === original.startsAt) {
          throw new Error('Choose a different time, today or later.');
        }
        // Compare UTC intervals for each schedule's own calendar, including neighboring days.
        const rules = await records.query().fetch();
        const cancelled = new Set(
          (
            await attendance
              .query(
                Q.where(
                  'starts_at',
                  Q.between(slot.startsAt - 86_400_000, slot.busyUntil + 86_400_000),
                ),
              )
              .fetch()
          )
            .map((item) => item.read())
            .filter((item) => item.outcome.status === 'cancelled')
            .map((item) => keyOf(item.scheduleId, item.originalLocalDate ?? item.localDate)),
        );
        const together = new Set(
          rules
            .map((item) => item.toSchedule())
            .filter((item) => sharesBatch(item, rule))
            .map((item) => item.id),
        );
        if (
          existingMoves.some(
            (item) =>
              !together.has(item.scheduleId) &&
              !cancelled.has(keyOf(item.scheduleId, item.original.localDate)) &&
              occurrencesConflict(item.replacement, slot),
          )
        )
          throw new Error('This time overlaps another replacement class or its travel buffer.');
        for (const existing of rules.map((item) => item.toSchedule())) {
          if (sharesBatch(existing, rule)) continue;
          const day = createWallClock(existing.timezone).dateAt(slot.startsAt);
          const found = weeklyOccurrences(
            existing,
            addCalendarDays(day, -1),
            addCalendarDays(day, 1),
            existing.timezone,
          );
          if (
            found.occurrences.some((occurrence) => {
              const otherKey = keyOf(existing.id, occurrence.localDate);
              return (
                otherKey !== key &&
                !moved.has(otherKey) &&
                !cancelled.has(otherKey) &&
                occurrencesConflict(occurrence, slot)
              );
            })
          )
            throw new Error('This time overlaps ' + existing.title + ' or its travel buffer.');
        }
        const details: LocalReplacement = {
          scheduleId,
          original,
          replacement: slot,
          startTime: parsed.startTime,
          kind: original.startsAt <= now ? 'makeup' : 'rescheduled',
        };
        await replacements.create((record) => record.write(key, details));
        return details;
      });
    },
    /** Stops the routines of one tuition after the given day. */
    async endRoutines(enrollmentId: string, lastDay: string) {
      return audited.write(async () => {
        if (issue) throw new Error(issue);
        for (const record of await records.query().fetch()) {
          const { timezone, ...rule } = record.toSchedule();
          Reflect.deleteProperty(rule, 'id');
          if (rule.enrollmentId !== enrollmentId) continue;
          const endsOn = lastDay < rule.startsOn ? rule.startsOn : lastDay;
          if (rule.endsOn && rule.endsOn <= endsOn) continue;
          await record.update((draft) => draft.writeRule({ ...rule, endsOn }, timezone));
        }
      });
    },
    async listStudentAttendance(studentId: string) {
      // v2 attendance stores the student in its snapshot. A future migration can index it.
      return (await attendance.query().fetch())
        .map((row) => row.read())
        .filter((row) => row.studentId === studentId);
    },
    async listAttendance(from: number, through: number) {
      const rows = await attendance
        .query(Q.where('starts_at', Q.between(from, through)), Q.sortBy('starts_at', Q.desc))
        .fetch();
      return rows.map((row) => row.read());
    },
    async recordAttendance(
      scheduleId: string,
      studentId: string,
      studentName: string,
      date: string,
      values: AttendanceInput,
      expectedStartsAt: number,
    ) {
      const outcome = attendanceInput.parse(values);
      return audited.write(async () => {
        if (issue) throw new Error(issue);
        const rule = (await records.find(scheduleId)).toSchedule();
        if (rule.studentId !== studentId) throw new Error('Student does not match this class.');
        const key = keyOf(scheduleId, date);
        const move = (await replacements.query(Q.where('occurrence_key', key)).fetch())[0]?.read();
        const occurrence =
          move?.replacement ?? weeklyOccurrences(rule, date, date, rule.timezone).occurrences[0];
        if (!occurrence) throw new Error('No scheduled class on this date.');
        if (occurrence.startsAt !== expectedStartsAt)
          throw new Error('This class time changed. Reopen the schedule.');
        const now = Date.now();
        if (!canRecordAttendance(outcome, occurrence.startsAt, now)) {
          throw new Error('This class has not started yet.');
        }
        // One immutable result per scheduled local date, even if a future rule changes.
        if (await attendance.query(Q.where('occurrence_key', key)).fetchCount()) {
          throw new Error('Attendance is already saved for this class.');
        }
        const snapshot = classSnapshot.parse({
          scheduleId,
          studentId,
          studentName,
          title: rule.title,
          timezone: rule.timezone,
          localDate: occurrence.localDate,
          ...(move ? { originalLocalDate: date } : {}),
          startsAt: occurrence.startsAt,
          endsAt: occurrence.endsAt,
          recordedAt: now,
          outcome,
        });
        await attendance.create((record) => record.write(key, snapshot));
        return snapshot;
      });
    },
    async list(studentId?: string) {
      const rows = await records
        .query(...(studentId ? [Q.where('student_id', studentId)] : []))
        .fetch();
      return rows.map((record) => record.toSchedule());
    },
    /** Throws when the proposed rule would overlap a class or a replacement class. */
    assertFree,
    async create(values: WeeklySchedule, timezone: string) {
      const input = weeklyScheduleInput.parse(values);
      const record = await audited.write(async () => {
        await assertFree(input, timezone);
        return records.create((draft) => draft.writeRule(input, timezone));
      });
      return record.toSchedule();
    },
  };
}

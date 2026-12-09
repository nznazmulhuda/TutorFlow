import { appSchema, Database, Model, Q, tableSchema } from '@nozbe/watermelondb';
import { createTable, schemaMigrations } from '@nozbe/watermelondb/Schema/migrations';
import LokiJSAdapter from '@nozbe/watermelondb/adapters/lokijs';
import {
  attendanceInput,
  canRecordAttendance,
  classSnapshot,
  createWallClock,
  weeklyOccurrences,
  weeklyScheduleInput,
  type AttendanceInput,
  type ClassSnapshot,
  type WeeklySchedule,
} from '@tutorflow/validation';

export type LocalSchedule = WeeklySchedule & { id: string; timezone: string };

const attendanceTable = tableSchema({
  name: 'class_attendance',
  columns: [
    { name: 'occurrence_key', type: 'string', isIndexed: true },
    { name: 'starts_at', type: 'number', isIndexed: true },
    { name: 'snapshot', type: 'string' },
  ],
});

const schema = appSchema({
  version: 2,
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
  ],
});

const migrations = schemaMigrations({
  migrations: [
    {
      toVersion: 2,
      steps: [createTable({ name: attendanceTable.name, columns: attendanceTable.columnArray })],
    },
  ],
});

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
    adapter: new LokiJSAdapter({
      dbName: name + '-schedules',
      schema,
      migrations,
      useWebWorker: false,
      useIncrementalIndexedDB: true,
      extraLokiOptions: { autosaveInterval: 300 },
      onSetUpError: () => fail('Schedules could not open. Reload TutorFlow and try again.'),
      onQuotaExceededError: () =>
        fail('Browser storage is full. Recent schedules may not be saved.'),
      extraIncrementalIDBOptions: {
        onDidOverwrite: () => fail('Schedules changed in another tab. Reload before editing.'),
        onversionchange: () => fail('Schedule storage was updated. Reload before editing.'),
      },
    }),
    modelClasses: [ScheduleRecord, AttendanceRecord],
  });
  const records = db.get<ScheduleRecord>('weekly_schedules');

  const attendance = db.get<AttendanceRecord>('class_attendance');

  return {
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
    ) {
      const outcome = attendanceInput.parse(values);
      return db.write(async () => {
        if (issue) throw new Error(issue);
        const rule = (await records.find(scheduleId)).toSchedule();
        if (rule.studentId !== studentId) throw new Error('Student does not match this class.');
        const occurrence = weeklyOccurrences(rule, date, date, rule.timezone).occurrences[0];
        if (!occurrence) throw new Error('No scheduled class on this date.');
        const now = Date.now();
        if (!canRecordAttendance(outcome, occurrence.startsAt, now)) {
          throw new Error('This class has not started yet.');
        }
        // One immutable result per scheduled local date, even if a future rule changes.
        const key = scheduleId + ':' + date;
        if (await attendance.query(Q.where('occurrence_key', key)).fetchCount()) {
          throw new Error('Attendance is already saved for this class.');
        }
        const snapshot = classSnapshot.parse({
          scheduleId,
          studentId,
          studentName,
          title: rule.title,
          timezone: rule.timezone,
          localDate: date,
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
    async create(values: WeeklySchedule, timezone: string) {
      const input = weeklyScheduleInput.parse(values);
      createWallClock(timezone);
      const record = await db.write(async () => {
        if (issue) throw new Error(issue);
        return records.create((draft) => draft.writeRule(input, timezone));
      });
      return record.toSchedule();
    },
  };
}

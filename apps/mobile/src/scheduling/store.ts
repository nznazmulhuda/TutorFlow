import { appSchema, Database, Model, Q, tableSchema } from '@nozbe/watermelondb';
import LokiJSAdapter from '@nozbe/watermelondb/adapters/lokijs';
import { createWallClock, weeklyScheduleInput, type WeeklySchedule } from '@tutorflow/validation';

export type LocalSchedule = WeeklySchedule & { id: string; timezone: string };

const schema = appSchema({
  version: 1,
  tables: [
    tableSchema({
      name: 'weekly_schedules',
      columns: [
        { name: 'student_id', type: 'string', isIndexed: true },
        { name: 'timezone', type: 'string' },
        { name: 'rule', type: 'string' },
      ],
    }),
  ],
});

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
    modelClasses: [ScheduleRecord],
  });
  const records = db.get<ScheduleRecord>('weekly_schedules');

  return {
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

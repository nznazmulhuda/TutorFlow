import { hasUnsyncedChanges } from '@nozbe/watermelondb/sync';
import { localAcademicSync } from '../sync/academic-store';
import { appSchema, Database, Model, Q, tableSchema } from '@nozbe/watermelondb';
import { workspaceAdapter } from '../db/workspace-adapter';
import {
  homeworkInput,
  homeworkSnapshot,
  nextHomeworkStatus,
  type Homework,
  type HomeworkInput,
  type HomeworkStatus,
} from '@tutorflow/validation';

const table = tableSchema({
  name: 'local_homework',
  columns: [
    { name: 'student_id', type: 'string', isIndexed: true },
    { name: 'snapshot', type: 'string' },
  ],
});

class HomeworkRecord extends Model {
  static table = table.name;
  read() {
    return { ...homeworkSnapshot.parse(JSON.parse(String(this._getRaw('snapshot')))), id: this.id };
  }
  write(value: Homework) {
    this._setRaw('student_id', value.studentId);
    this._setRaw('snapshot', JSON.stringify(value));
  }
}

export function createHomeworkStore(name: string, fail: (message: string) => void) {
  // A dedicated tutor database with its own Watermelon synchronization checkpoint.
  const db = new Database({
    adapter: workspaceAdapter({
      dbName: name + '-homework',
      schema: appSchema({ version: 1, tables: [table] }),
      onSetUpError: () => fail('Homework storage could not open. Reload TutorFlow.'),
      onQuotaExceededError: () => fail('Browser storage is full. Changes may not have saved.'),
      extraIncrementalIDBOptions: {
        onDidOverwrite: () => fail('Local storage changed. Reload TutorFlow before editing.'),
        onversionchange: () => fail('Local storage changed. Reload TutorFlow before editing.'),
      },
    }),
    modelClasses: [HomeworkRecord],
  });
  const records = db.get<HomeworkRecord>(table.name);
  return {
    synchronize: localAcademicSync(db),
    hasPendingChanges: () => hasUnsyncedChanges({ database: db }),
    async list(studentId: string) {
      const rows = await records.query(Q.where('student_id', studentId)).fetch();
      return rows
        .map((row) => row.read())
        .sort((a, b) => b.addedAt - a.addedAt || a.id.localeCompare(b.id));
    },
    async add(input: HomeworkInput) {
      const value: Homework = {
        ...homeworkInput.parse(input),
        status: 'assigned',
        addedAt: Date.now(),
      };
      return db.write(() => records.create((record) => record.write(value)));
    },
    async advance(studentId: string, id: string, expected: HomeworkStatus) {
      await db.write(async () => {
        const record = await records.find(id);
        const current = record.read();
        if (studentId !== current.studentId || current.status !== expected)
          throw new Error('This homework changed. Reload and try again.');
        const status = nextHomeworkStatus(current.status);
        if (!status) throw new Error('This homework has already been reviewed.');
        await record.update((draft) => draft.write({ ...current, status }));
      });
    },
  };
}

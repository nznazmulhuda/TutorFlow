import { hasUnsyncedChanges } from '@nozbe/watermelondb/sync';
import { localAcademicSync } from '../sync/academic-store';
import { appSchema, Database, Model, Q, tableSchema } from '@nozbe/watermelondb';
import { workspaceAdapter } from '../db/workspace-adapter';
import { examSnapshot, type Exam, type ExamInput, type ExamResult } from '@tutorflow/validation';

const table = tableSchema({
  name: 'local_exams',
  columns: [
    { name: 'student_id', type: 'string', isIndexed: true },
    { name: 'snapshot', type: 'string' },
  ],
});

class ExamRecord extends Model {
  static table = table.name;
  read() {
    return { ...examSnapshot.parse(JSON.parse(String(this._getRaw('snapshot')))), id: this.id };
  }
  write(value: Exam) {
    this._setRaw('student_id', value.studentId);
    this._setRaw('snapshot', JSON.stringify(value));
  }
}

export function createExamStore(name: string, fail: (message: string) => void) {
  // A dedicated tutor database with its own Watermelon synchronization checkpoint.
  const db = new Database({
    adapter: workspaceAdapter({
      dbName: name + '-exams',
      schema: appSchema({ version: 1, tables: [table] }),
      onSetUpError: () => fail('Exam storage could not open. Reload TutorFlow.'),
      onQuotaExceededError: () => fail('Browser storage is full. Changes may not have saved.'),
      extraIncrementalIDBOptions: {
        onDidOverwrite: () => fail('Local storage changed. Reload TutorFlow before editing.'),
        onversionchange: () => fail('Local storage changed. Reload TutorFlow before editing.'),
      },
    }),
    modelClasses: [ExamRecord],
  });
  const records = db.get<ExamRecord>(table.name);
  return {
    synchronize: localAcademicSync(db),
    hasPendingChanges: () => hasUnsyncedChanges({ database: db }),
    async list(studentId: string) {
      const rows = await records.query(Q.where('student_id', studentId)).fetch();
      return rows
        .map((row) => row.read())
        .sort((a, b) => b.heldOn.localeCompare(a.heldOn) || a.id.localeCompare(b.id));
    },
    async add(input: ExamInput) {
      const value = examSnapshot.parse({ ...input, result: null });
      await db.write(() => records.create((record) => record.write(value)));
    },
    async recordMarks(studentId: string, id: string, result: ExamResult) {
      await db.write(async () => {
        const record = await records.find(id);
        const current = record.read();
        if (current.studentId !== studentId)
          throw new Error('This exam does not belong to the student.');
        const value = examSnapshot.parse({ ...current, result });
        await record.update((draft) => draft.write(value));
      });
    },
  };
}

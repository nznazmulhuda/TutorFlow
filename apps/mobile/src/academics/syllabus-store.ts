import { hasUnsyncedChanges } from '@nozbe/watermelondb/sync';
import { localAcademicSync } from '../sync/academic-store';
import { appSchema, Database, Model, Q, tableSchema } from '@nozbe/watermelondb';
import { workspaceAdapter } from '../db/workspace-adapter';
import {
  syllabusInput,
  syllabusSnapshot,
  syllabusStatus,
  type SyllabusItem,
  type SyllabusInput,
  type SyllabusStatus,
} from '@tutorflow/validation';

const table = tableSchema({
  name: 'local_syllabus',
  columns: [
    { name: 'student_id', type: 'string', isIndexed: true },
    { name: 'snapshot', type: 'string' },
  ],
});

class SyllabusRecord extends Model {
  static table = table.name;
  read() {
    return { ...syllabusSnapshot.parse(JSON.parse(String(this._getRaw('snapshot')))), id: this.id };
  }
  write(value: SyllabusItem) {
    this._setRaw('student_id', value.studentId);
    this._setRaw('snapshot', JSON.stringify(value));
  }
}

export function createSyllabusStore(name: string, fail: (message: string) => void) {
  // A dedicated tutor database with its own Watermelon synchronization checkpoint.
  const db = new Database({
    adapter: workspaceAdapter({
      dbName: name + '-syllabus',
      schema: appSchema({ version: 1, tables: [table] }),
      onSetUpError: () => fail('Syllabus storage could not open. Reload TutorFlow.'),
      onQuotaExceededError: () => fail('Browser storage is full. Changes may not have saved.'),
      extraIncrementalIDBOptions: {
        onDidOverwrite: () => fail('Local storage changed. Reload TutorFlow before editing.'),
        onversionchange: () => fail('Local storage changed. Reload TutorFlow before editing.'),
      },
    }),
    modelClasses: [SyllabusRecord],
  });
  const records = db.get<SyllabusRecord>(table.name);
  return {
    synchronize: localAcademicSync(db),
    hasPendingChanges: () => hasUnsyncedChanges({ database: db }),
    async list(studentId: string) {
      const rows = await records.query(Q.where('student_id', studentId)).fetch();
      return rows
        .map((row) => row.read())
        .sort((a, b) => b.addedAt - a.addedAt || a.id.localeCompare(b.id));
    },
    async add(input: SyllabusInput) {
      const value: SyllabusItem = {
        ...syllabusInput.parse(input),
        status: 'planned',
        addedAt: Date.now(),
      };
      return db.write(() => records.create((record) => record.write(value)));
    },
    async updateStatus(
      studentId: string,
      id: string,
      expected: SyllabusStatus,
      target: SyllabusStatus,
    ) {
      await db.write(async () => {
        const record = await records.find(id);
        const current = record.read();
        if (current.studentId !== studentId || current.status !== expected) {
          throw new Error('This syllabus topic changed. Reload and try again.');
        }
        const status = syllabusStatus.parse(target);
        if (status === current.status) return;
        await record.update((draft) => draft.write({ ...current, status }));
      });
    },
  };
}

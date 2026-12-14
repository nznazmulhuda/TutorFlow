import { appSchema, Database, Model, tableSchema } from '@nozbe/watermelondb';
import { batchInput, type BatchInput, type TeachingTerms } from '@tutorflow/validation';
import { createTable, schemaMigrations } from '@nozbe/watermelondb/Schema/migrations';
import { hasUnsyncedChanges } from '@nozbe/watermelondb/sync';
import { workspaceAdapter } from '../db/workspace-adapter';
import { localAcademicSync } from '../sync/academic-store';
import type { TeacherDetails } from '../workspace/teacher-details';

export type LocalBatch = BatchInput & { id: string };
/** One tuition of one student: in a batch, or alone on their own terms. */
export type BatchMember = {
  id: string;
  studentId: string;
  batchId?: string;
  title: string;
  joinedOn: string;
  endedOn?: string;
  discountMinor?: number;
  /** Only for a student outside a batch; a batch member follows the batch. */
  terms?: TeachingTerms;
};

const table = (name: string) =>
  tableSchema({ name, columns: [{ name: 'snapshot', type: 'string' }] });

class SnapshotRecord extends Model {
  read<T>() {
    return JSON.parse(String(this._getRaw('snapshot'))) as T;
  }
  write(value: unknown) {
    this._setRaw('snapshot', JSON.stringify(value));
  }
}
class BatchRecord extends SnapshotRecord {
  static table = 'batches';
}
class MemberRecord extends SnapshotRecord {
  static table = 'batch_members';
}
class TeacherRecord extends SnapshotRecord {
  static table = 'teacher_details';
}
const teacherId = 'profile';

// Batches, their members and the teacher's details share one sync checkpoint.
export function createBatchStore(name: string, reportIssue: (message: string) => void) {
  let issue: string | undefined;
  const fail = (message: string) => {
    issue = message;
    reportIssue(message);
  };
  const db = new Database({
    adapter: workspaceAdapter({
      dbName: name + '-batches',
      schema: appSchema({
        version: 2,
        tables: [table(BatchRecord.table), table(MemberRecord.table), table(TeacherRecord.table)],
      }),
      migrations: schemaMigrations({
        migrations: [
          {
            toVersion: 2,
            steps: [
              createTable({
                name: TeacherRecord.table,
                columns: [{ name: 'snapshot', type: 'string' }],
              }),
            ],
          },
        ],
      }),
      onSetUpError: () => fail('Batch storage could not open. Reload TutorFlow.'),
      onQuotaExceededError: () => fail('Browser storage is full. Recent batches may not be saved.'),
      extraIncrementalIDBOptions: {
        onDidOverwrite: () => fail('Batches changed in another tab. Reload before editing.'),
        onversionchange: () => fail('Batch storage changed. Reload before editing.'),
      },
    }),
    modelClasses: [BatchRecord, MemberRecord, TeacherRecord],
  });
  const batches = db.get<BatchRecord>(BatchRecord.table);
  const members = db.get<MemberRecord>(MemberRecord.table);
  const teachers = db.get<TeacherRecord>(TeacherRecord.table);
  const synchronize = localAcademicSync(db);

  async function list(): Promise<LocalBatch[]> {
    return (await batches.query().fetch())
      .map((row) => ({ ...batchInput.parse(row.read()), id: row.id }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }
  async function teacher() {
    return (await teachers.query().fetch()).find((row) => row.id === teacherId);
  }
  return {
    list,
    synchronize,
    hasPendingChanges: () => hasUnsyncedChanges({ database: db }),
    async readTeacher() {
      return (await teacher())?.read<TeacherDetails>();
    },
    async saveTeacher(details: TeacherDetails) {
      await db.write(async () => {
        if (issue) throw new Error(issue);
        const saved = await teacher();
        if (saved) await saved.update((draft) => draft.write(details));
        else
          await teachers.create((draft) => {
            draft._raw.id = teacherId;
            draft.write(details);
          });
      });
    },
    async listMembers() {
      return (await members.query().fetch()).map((row) => {
        const saved = row.read<BatchMember>();
        return { ...saved, id: saved.id ?? row.id.replace(':', '_') };
      });
    },
    async create(id: string, values: BatchInput) {
      const batch = batchInput.parse(values);
      return db.write(async () => {
        if (issue) throw new Error(issue);
        const same = (await list()).some(
          (item) => item.name.toLowerCase() === batch.name.toLowerCase(),
        );
        if (same) throw new Error('A batch with this name already exists.');
        await batches.create((draft) => {
          draft._raw.id = id;
          draft.write(batch);
        });
        return { ...batch, id };
      });
    },
    async addMember(member: BatchMember) {
      await db.write(async () => {
        if (issue) throw new Error(issue);
        await members.create((draft) => {
          draft._raw.id = member.id;
          draft.write(member);
        });
      });
    },
    async updateMember(member: BatchMember) {
      await db.write(async () => {
        if (issue) throw new Error(issue);
        const rows = await members.query().fetch();
        const row = rows.find(
          (item) => (item.read<BatchMember>().id ?? item.id.replace(':', '_')) === member.id,
        );
        if (!row) throw new Error('That tuition no longer exists.');
        await row.update((draft) => draft.write(member));
      });
    },
    async updateTerms(id: string, terms: TeachingTerms) {
      await db.write(async () => {
        if (issue) throw new Error(issue);
        const row = await batches.find(id);
        const batch = batchInput.parse({ ...row.read<BatchInput>(), terms });
        await row.update((draft) => draft.write(batch));
      });
    },
  };
}

import { appSchema, Database, Model, tableSchema } from '@nozbe/watermelondb';
import { batchInput, type BatchInput } from '@tutorflow/validation';
import { workspaceAdapter } from '../db/workspace-adapter';

export type LocalBatch = BatchInput & { id: string };
export type BatchMember = { batchId: string; studentId: string; joinedOn: string };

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

// Batches stay on this device. The classes and billing plans they create sync like any other.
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
        version: 1,
        tables: [table(BatchRecord.table), table(MemberRecord.table)],
      }),
      onSetUpError: () => fail('Batch storage could not open. Reload TutorFlow.'),
      onQuotaExceededError: () => fail('Browser storage is full. Recent batches may not be saved.'),
      extraIncrementalIDBOptions: {
        onDidOverwrite: () => fail('Batches changed in another tab. Reload before editing.'),
        onversionchange: () => fail('Batch storage changed. Reload before editing.'),
      },
    }),
    modelClasses: [BatchRecord, MemberRecord],
  });
  const batches = db.get<BatchRecord>(BatchRecord.table);
  const members = db.get<MemberRecord>(MemberRecord.table);

  async function list(): Promise<LocalBatch[]> {
    return (await batches.query().fetch())
      .map((row) => ({ ...batchInput.parse(row.read()), id: row.id }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }
  return {
    list,
    async listMembers() {
      return (await members.query().fetch()).map((row) => row.read<BatchMember>());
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
          draft._raw.id = member.batchId + ':' + member.studentId;
          draft.write(member);
        });
      });
    },
  };
}

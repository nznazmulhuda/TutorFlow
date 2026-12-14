import type { Database } from '@nozbe/watermelondb';
import {
  synchronize,
  type SyncDatabaseChangeSet,
  type SyncTableChangeSet,
} from '@nozbe/watermelondb/sync/index.js';
import { asUpdates } from './as-updates.ts';
import type { SyncTransport } from './transport.ts';

const conflictKey = 'tutorflow-student-conflicts-v1';
const labels = {
  full_name: 'Name',
  phone: 'Phone',
  institution: 'Institution',
  grade: 'Grade',
  address: 'Address',
  enrollment_date: 'Enrollment date',
  monthly_fee_minor: 'Monthly fee',
  notes: 'Notes',
  status: 'Status',
};
const tablesToReview = ['students', 'guardians'] as const;
type ReviewTable = (typeof tablesToReview)[number];
type Field = keyof typeof labels;
const reviewFields: Record<ReviewTable, Field[]> = {
  students: Object.keys(labels) as Field[],
  guardians: ['full_name', 'phone'],
};
type Value = string | number | null;
type Fields = { field: Field; label: string; local: Value; cloud: Value };
export type StudentSyncConflict = {
  table: ReviewTable;
  id: string;
  name: string;
  differences: Fields[];
};
type StoredConflict =
  | StudentSyncConflict
  | (Omit<StudentSyncConflict, 'table' | 'name'> & {
      student: string;
    });
const keyFor = (table: ReviewTable, id: string) => `${table}:${id}`;
type TableChanges = Record<string, SyncTableChangeSet>;

function normalized(value: unknown): Value {
  return typeof value === 'string' || typeof value === 'number' ? value : null;
}

function compareVersions(
  table: ReviewTable,
  local: Record<string, unknown>,
  cloud: Record<string, unknown>,
  existing?: StudentSyncConflict,
): StudentSyncConflict | null {
  const dirty = new Set(String(local._changed ?? '').split(','));
  const differences = reviewFields[table].flatMap((field) => {
    const a = normalized(local[field]),
      b = normalized(cloud[field]);
    const pending = existing?.differences.some((value) => value.field === field);
    return a !== b && (dirty.has(field) || pending || local._status === 'created')
      ? [{ field, label: labels[field], local: a, cloud: b }]
      : [];
  });
  return differences.length
    ? {
        table,
        id: String(local.id),
        name: String(
          local.full_name || cloud.full_name || (table === 'students' ? 'Student' : 'Guardian'),
        ),
        differences,
      }
    : null;
}

export function protectStudentSync(database: Database) {
  let active: Promise<void> | undefined;
  let tail = Promise.resolve();
  const observers = new Set<() => void>();
  async function acquire() {
    const previous = tail;
    let release!: () => void;
    tail = new Promise<void>((resolve) => {
      release = resolve;
    });
    await previous;
    return release;
  }
  async function read() {
    const saved = (await database.localStorage.get<StoredConflict[]>(conflictKey)) ?? [];
    return saved.map((item): StudentSyncConflict =>
      'table' in item
        ? item
        : { table: 'students', id: item.id, name: item.student, differences: item.differences },
    );
  }
  async function persist(value: StudentSyncConflict[]) {
    await database.localStorage.set(conflictKey, value);
    for (const notify of observers) notify();
  }
  async function write<T>(task: () => Promise<T>) {
    const release = await acquire();
    try {
      return await database.write(task);
    } finally {
      release();
    }
  }

  return {
    write,
    list: read,
    observe(callback: () => void) {
      observers.add(callback);
      return () => {
        observers.delete(callback);
      };
    },
    async resolve(snapshot: StudentSyncConflict, choice: 'local' | 'cloud') {
      return write(async () => {
        const inbox = await read();
        const matches = (item: StudentSyncConflict) =>
          item.table === snapshot.table && item.id === snapshot.id;
        const saved = inbox.find(matches);
        if (!saved || JSON.stringify(saved) !== JSON.stringify(snapshot)) return false;
        const row = await database.get(saved.table).find(saved.id);
        if (
          saved.differences.some(({ field, local }) => normalized(row._getRaw(field)) !== local)
        ) {
          const updated = {
            ...saved,
            differences: saved.differences.map((field) => ({
              ...field,
              local: normalized(row._getRaw(field.field)),
            })),
          };
          await persist(inbox.map((item) => (matches(item) ? updated : item)));
          return false;
        }
        if (choice === 'cloud') {
          await row.update((draft) => {
            for (const { field, cloud } of saved.differences) draft._setRaw(field, cloud);
          });
        }
        // Choosing local keeps dirty fields; the next pull will question a newer cloud edit again.
        await persist(inbox.filter((item) => !matches(item)));
        return true;
      });
    },
    synchronize(transport: SyncTransport) {
      if (active) return active;
      let remote: SyncDatabaseChangeSet | undefined;
      let release: (() => void) | undefined;
      active = synchronize({
        database,
        migrationsEnabledAtVersion: 1,
        sendCreatedAsUpdated: true,
        async pullChanges(args) {
          const response = await transport.pullChanges(args);
          if (!('changes' in response)) throw new Error('Unexpected student sync response');
          remote = response.changes;
          return { ...response, changes: asUpdates(response.changes) };
        },
        async onWillApplyRemoteChanges() {
          release = await acquire();
          const prior = await read();
          const inbox = new Map(prior.map((row) => [keyFor(row.table, row.id), row]));
          for (const collection of tablesToReview) {
            const table = (remote as TableChanges | undefined)?.[collection];
            if (!table) continue;
            const incoming = [...table.created, ...table.updated];
            if (incoming.length) {
              const candidates = new Set(incoming.map(({ id }) => id));
              const local = new Map(
                (await database.get(collection).query().fetch())
                  .filter(({ id }) => candidates.has(id))
                  .map((row) => [row.id, row._raw]),
              );
              for (const cloud of incoming) {
                const here = local.get(cloud.id);
                const key = keyFor(collection, cloud.id);
                const queued = inbox.get(key);
                if (!here || (!queued && here._status !== 'updated' && here._status !== 'created'))
                  continue;
                const next = compareVersions(collection, here, cloud, queued);
                if (next) inbox.set(key, next);
                else inbox.delete(key);
              }
            }
            // Tombstone-vs-edit needs an explicit restore-as-new workflow; this
            // inbox only reconciles fields on a record that still exists.
            for (const id of table.deleted) inbox.delete(keyFor(collection, id));
          }
          if (JSON.stringify([...inbox.values()]) !== JSON.stringify(prior))
            await persist([...inbox.values()]);
        },
        async onDidPullChanges() {
          release?.();
          release = undefined;
        },
        async pushChanges(args) {
          const inbox = await read();
          if (!inbox.length) return transport.pushChanges(args);
          const changes = { ...(args.changes as TableChanges) };
          const experimentalRejectedIds: Record<string, string[]> = {};
          for (const collection of tablesToReview) {
            const table = changes[collection];
            if (!table) continue;
            const ids = new Set(
              inbox.filter((row) => row.table === collection).map(({ id }) => id),
            );
            if (!ids.size) continue;
            experimentalRejectedIds[collection] = [
              ...table.created.filter(({ id }) => ids.has(id)).map(({ id }) => id),
              ...table.updated.filter(({ id }) => ids.has(id)).map(({ id }) => id),
              ...table.deleted.filter((id) => ids.has(id)),
            ];
            changes[collection] = {
              created: table.created.filter(({ id }) => !ids.has(id)),
              updated: table.updated.filter(({ id }) => !ids.has(id)),
              deleted: table.deleted.filter((id) => !ids.has(id)),
            };
          }
          if (
            Object.values(changes).some(
              (table) => table.created.length || table.updated.length || table.deleted.length,
            )
          )
            await transport.pushChanges({ ...args, changes });
          return { experimentalRejectedIds };
        },
      }).finally(() => {
        release?.();
        active = undefined;
      });
      return active;
    },
  };
}

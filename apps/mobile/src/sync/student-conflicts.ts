import type { Database } from '@nozbe/watermelondb';
import {
  synchronize,
  type SyncDatabaseChangeSet,
  type SyncTableChangeSet,
} from '@nozbe/watermelondb/sync/index.js';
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
type Field = keyof typeof labels;
type Value = string | number | null;
type Fields = { field: Field; label: string; local: Value; cloud: Value };
export type StudentSyncConflict = { id: string; student: string; differences: Fields[] };
type TableChanges = Record<string, SyncTableChangeSet>;

function normalized(value: unknown): Value {
  return typeof value === 'string' || typeof value === 'number' ? value : null;
}

export function compareStudentVersions(
  local: Record<string, unknown>,
  cloud: Record<string, unknown>,
  existing?: StudentSyncConflict,
): StudentSyncConflict | null {
  const dirty = new Set(String(local._changed ?? '').split(','));
  const differences = (Object.keys(labels) as Field[]).flatMap((field) => {
    const a = normalized(local[field]),
      b = normalized(cloud[field]);
    const pending = existing?.differences.some((value) => value.field === field);
    return a !== b && (dirty.has(field) || pending || local._status === 'created')
      ? [{ field, label: labels[field], local: a, cloud: b }]
      : [];
  });
  return differences.length
    ? {
        id: String(local.id),
        student: String(local.full_name || cloud.full_name || 'Student'),
        differences,
      }
    : null;
}

export function protectStudentSync(database: Database) {
  const students = database.get('students');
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
    return (await database.localStorage.get<StudentSyncConflict[]>(conflictKey)) ?? [];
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
        const saved = inbox.find((item) => item.id === snapshot.id);
        if (!saved || JSON.stringify(saved) !== JSON.stringify(snapshot)) return false;
        const row = await students.find(saved.id);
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
          await persist(inbox.map((item) => (item.id === saved.id ? updated : item)));
          return false;
        }
        if (choice === 'cloud') {
          await row.update((draft) => {
            for (const { field, cloud } of saved.differences) draft._setRaw(field, cloud);
          });
        }
        // Choosing local keeps dirty fields; the next pull will question a newer cloud edit again.
        await persist(inbox.filter((item) => item.id !== saved.id));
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
        async pullChanges(args) {
          const response = await transport.pullChanges(args);
          if (!('changes' in response)) throw new Error('Unexpected student sync response');
          remote = response.changes;
          return response;
        },
        async onWillApplyRemoteChanges() {
          release = await acquire();
          const table = (remote as TableChanges | undefined)?.students;
          if (!table) return;
          const incoming = [...table.created, ...table.updated];
          if (!incoming.length && !table.deleted.length) return;
          const prior = await read();
          const inbox = new Map(prior.map((row) => [row.id, row]));
          const candidates = new Set(incoming.map(({ id }) => id));
          const local = new Map(
            (await students.query().fetch())
              .filter(({ id }) => candidates.has(id))
              .map((row) => [row.id, row._raw]),
          );
          for (const cloud of incoming) {
            const here = local.get(cloud.id);
            const queued = inbox.get(cloud.id);
            if (!here || (!queued && here._status !== 'updated' && here._status !== 'created'))
              continue;
            const next = compareStudentVersions(here, cloud, queued);
            if (next) inbox.set(next.id, next);
            else inbox.delete(cloud.id);
          }
          // The current app archives students rather than deleting them. Do not
          // keep an obsolete decision if a future compatible server tombstones one.
          for (const id of table.deleted) inbox.delete(id);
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
          const ids = new Set(inbox.map(({ id }) => id));
          const tables = args.changes as TableChanges;
          const student = tables.students;
          if (!student) return transport.pushChanges(args);
          const blocked = [
            ...student.created.filter(({ id }) => ids.has(id)).map(({ id }) => id),
            ...student.updated.filter(({ id }) => ids.has(id)).map(({ id }) => id),
            ...student.deleted.filter((id) => ids.has(id)),
          ];
          const changes = {
            ...tables,
            students: {
              created: student.created.filter(({ id }) => !ids.has(id)),
              updated: student.updated.filter(({ id }) => !ids.has(id)),
              deleted: student.deleted.filter((id) => !ids.has(id)),
            },
          };
          if (
            Object.values(changes).some(
              (table) => table.created.length || table.updated.length || table.deleted.length,
            )
          )
            await transport.pushChanges({ ...args, changes });
          return { experimentalRejectedIds: { students: blocked } };
        },
      }).finally(() => {
        release?.();
        active = undefined;
      });
      return active;
    },
  };
}

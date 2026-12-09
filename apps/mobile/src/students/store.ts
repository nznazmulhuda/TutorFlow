import { Database, Model, Q, appSchema, tableSchema } from '@nozbe/watermelondb';
import LokiJSAdapter from '@nozbe/watermelondb/adapters/lokijs';
import { studentCreate, studentStatuses, type StudentCreate } from '@tutorflow/validation';

type Status = (typeof studentStatuses)[number];
type Input = ReturnType<typeof studentCreate.parse>;

export type LocalStudent = {
  id: string;
  fullName: string;
  phone: string | null;
  institution: string | null;
  grade: string | null;
  address: string | null;
  enrollmentDate: string | null;
  monthlyFeeMinor: number | null;
  notes: string | null;
  status: Status;
};

const fields = {
  fullName: 'full_name',
  phone: 'phone',
  institution: 'institution',
  grade: 'grade',
  address: 'address',
  enrollmentDate: 'enrollment_date',
  monthlyFeeMinor: 'monthly_fee_minor',
  notes: 'notes',
} as const;

const entries = Object.entries(fields) as [keyof Input, (typeof fields)[keyof Input]][];
const schema = appSchema({
  version: 1,
  tables: [
    tableSchema({
      name: 'students',
      columns: [
        ...entries.map(([field, name]) => ({
          name,
          type: field === 'monthlyFeeMinor' ? ('number' as const) : ('string' as const),
          isOptional: field !== 'fullName',
        })),
        { name: 'status', type: 'string', isIndexed: true },
      ],
    }),
  ],
});

class StudentRecord extends Model {
  static table = 'students';

  toStudent(): LocalStudent {
    const text = (key: string) => {
      const value: unknown = this._getRaw(key);
      return typeof value === 'string' ? value : null;
    };
    const fee: unknown = this._getRaw('monthly_fee_minor');
    const status = studentStatuses.find((candidate) => candidate === this._getRaw('status'));
    return {
      id: this.id,
      fullName: text('full_name') ?? '',
      phone: text('phone'),
      institution: text('institution'),
      grade: text('grade'),
      address: text('address'),
      enrollmentDate: text('enrollment_date'),
      monthlyFeeMinor: typeof fee === 'number' ? fee : null,
      notes: text('notes'),
      status: status ?? 'active',
    };
  }

  setFields(input: Input) {
    for (const [key, column] of entries) this._setRaw(column, input[key] ?? null);
  }

  setStatus(status: Status) {
    this._setRaw('status', status);
  }
}

type StudentStore = ReturnType<typeof createStudentStore>;

function createStudentStore(name: string) {
  let issue: string | undefined;
  const listeners = new Set<(message: string) => void>();
  function fail(message: string) {
    issue = message;
    for (const listener of listeners) listener(message);
  }
  function ensureWritable() {
    if (issue) throw new Error(issue);
  }
  const db = new Database({
    adapter: new LokiJSAdapter({
      dbName: name,
      schema,
      useWebWorker: false,
      useIncrementalIndexedDB: true,
      extraLokiOptions: { autosaveInterval: 300 },
      onSetUpError: () => fail('Student storage could not open. Try reloading TutorFlow.'),
      onQuotaExceededError: () =>
        fail('This browser is out of storage. Recent changes may not have reached disk.'),
      extraIncrementalIDBOptions: {
        onDidOverwrite: () =>
          fail('Another instance changed local storage. Reload before editing again.'),
        onversionchange: () =>
          fail('Local storage changed in another tab. Reload before editing again.'),
      },
    }),
    modelClasses: [StudentRecord],
  });
  const records = db.get<StudentRecord>('students');

  return {
    onStorageIssue(listener: (message: string) => void) {
      listeners.add(listener);
      if (issue) listener(issue);
      return () => {
        listeners.delete(listener);
      };
    },
    async list() {
      const found = await records.query(Q.sortBy('full_name', Q.asc)).fetch();
      return found.map((model) => model.toStudent());
    },
    async create(values: StudentCreate) {
      const input = studentCreate.parse(values);
      await db.write(async () => {
        ensureWritable();
        await records.create((model) => {
          model.setFields(input);
          model.setStatus('active');
        });
      });
    },
    async update(id: string, values: StudentCreate) {
      const input = studentCreate.parse(values);
      await db.write(async () => {
        ensureWritable();
        const model = await records.find(id);
        if (model.toStudent().status === 'archived')
          throw new Error('Restore this student before editing.');
        await model.update((draft) => draft.setFields(input));
      });
    },
    async setArchived(id: string, archived: boolean) {
      await db.write(async () => {
        ensureWritable();
        const model = await records.find(id);
        await model.update((draft) => draft.setStatus(archived ? 'archived' : 'active'));
      });
    },
  };
}

// A root document holds its own account's lease until the document closes. This
// avoids stale Loki instances when users visit another tab or switch accounts.
const stores = new Map<string, Promise<StudentStore>>();

export function openStudentStore(tutorId: string): Promise<StudentStore> {
  if (!tutorId) return Promise.reject(new Error('A tutor workspace is required.'));
  const cached = stores.get(tutorId);
  if (cached) return cached;
  const opened = (async () => {
    if (!globalThis.indexedDB || !globalThis.crypto?.subtle || !globalThis.navigator?.locks) {
      throw new Error('This browser cannot open protected local student storage.');
    }
    const hash = await globalThis.crypto.subtle.digest(
      'SHA-256',
      new TextEncoder().encode(tutorId),
    );
    const name =
      'tutorflow-students-v1-' +
      Array.from(new Uint8Array(hash), (byte) => byte.toString(16).padStart(2, '0')).join('');
    return new Promise<StudentStore>((resolve, reject) => {
      void navigator.locks
        .request(name, { ifAvailable: true }, async (lock) => {
          if (!lock) throw new Error('Students are open in another tab. Close that tab and retry.');
          resolve(createStudentStore(name));
          // Web Locks releases this lease when the owning document is discarded.
          await new Promise<void>(() => {});
        })
        .catch(reject);
    });
  })();
  stores.set(tutorId, opened);
  void opened.catch(() => stores.delete(tutorId));
  return opened;
}

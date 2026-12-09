// A real Watermelon client on each side; authentication and database are isolated fixtures.
const assert = require('node:assert/strict');
const test = require('node:test');
const { createRequire } = require('node:module');
const { resolve } = require('node:path');
const { PGlite } = require('@electric-sql/pglite');
const { drizzle } = require('drizzle-orm/pglite');
const { migrate } = require('drizzle-orm/pglite/migrator');
const requireMobile = createRequire(resolve(__dirname, '../../mobile/package.json'));
const { Database, Model, appSchema, tableSchema } = requireMobile('@nozbe/watermelondb');
const LokiAdapter = requireMobile('@nozbe/watermelondb/adapters/lokijs').default;
const { synchronize, hasUnsyncedChanges } = requireMobile('@nozbe/watermelondb/sync');
const { LokiMemoryAdapter } = createRequire(requireMobile.resolve('@nozbe/watermelondb'))('lokijs');

const schema = appSchema({
  version: 2,
  tables: [
    tableSchema({
      name: 'students',
      columns: [
        ...['full_name', 'status'].map((name) => ({ name, type: 'string' })),
        ...['phone', 'institution', 'grade', 'address', 'enrollment_date', 'notes'].map((name) => ({
          name,
          type: 'string',
          isOptional: true,
        })),
        { name: 'monthly_fee_minor', type: 'number', isOptional: true },
      ],
    }),
    tableSchema({
      name: 'guardians',
      columns: [
        { name: 'full_name', type: 'string' },
        { name: 'phone', type: 'string', isOptional: true },
      ],
    }),
    tableSchema({
      name: 'student_guardians',
      columns: [
        { name: 'student_id', type: 'string' },
        { name: 'guardian_id', type: 'string' },
        { name: 'relationship', type: 'string', isOptional: true },
      ],
    }),
  ],
});
class Student extends Model {
  static table = 'students';
}
class Guardian extends Model {
  static table = 'guardians';
}
class Link extends Model {
  static table = 'student_guardians';
}

function client(name) {
  return new Database({
    adapter: new LokiAdapter({
      schema,
      dbName: name,
      useWebWorker: false,
      useIncrementalIndexedDB: true,
      _testLokiAdapter: new LokiMemoryAdapter(),
      extraLokiOptions: { autosave: false },
    }),
    modelClasses: [Student, Guardian, Link],
  });
}

const headers = { authorization: 'Bearer test.token.only' };
async function runSync(api, database, simulateLostResponse = false) {
  await synchronize({
    database,
    pullChanges: async ({ lastPulledAt, schemaVersion, migration }) => {
      const query = {
        lastPulledAt: String(lastPulledAt ?? 0),
        schemaVersion: String(schemaVersion),
      };
      if (migration) query.migration = JSON.stringify(migration);
      const response = await api.inject({
        method: 'GET',
        url: '/api/v1/sync/pull',
        query,
        headers,
      });
      if (response.statusCode !== 200) throw new Error('pull returned ' + response.statusCode);
      return response.json();
    },
    pushChanges: async ({ changes, lastPulledAt }) => {
      const response = await api.inject({
        method: 'POST',
        url: '/api/v1/sync/push',
        headers,
        payload: { changes, lastPulledAt },
      });
      if (response.statusCode !== 204) throw new Error('push returned ' + response.statusCode);
      if (simulateLostResponse) throw new Error('fixture lost acknowledgement after commit');
    },
  });
}

test('two Watermelon clients reconcile through Fastify and PostgreSQL after an interrupted push', async () => {
  const [{ createServer }, { createSyncRepository }] = await Promise.all([
    import('../src/app.ts'),
    import('../src/sync/repository.ts'),
  ]);
  const pg = new PGlite();
  const connection = drizzle(pg);
  const repository = createSyncRepository({
    transaction: (run) => connection.transaction((tx) => run((query) => tx.execute(query))),
  });
  const api = createServer({
    sync: repository,
    verifyIdToken: async () => ({ uid: 'fixture-user', emailVerified: true }),
  });

  try {
    await migrate(connection, { migrationsFolder: resolve(__dirname, '../drizzle') });
    await pg.exec("INSERT INTO users (id, display_name) VALUES ('fixture-user', 'Fixture Tutor')");
    const a = client('sync-full-device-a');
    const b = client('sync-full-device-b');
    const created = await a.write(() =>
      a.get('students').create((row) => {
        row._setRaw('full_name', 'Local Student');
        row._setRaw('status', 'active');
        row._setRaw('monthly_fee_minor', 129925);
      }),
    );

    await assert.rejects(runSync(api, a, true), /lost acknowledgement/);
    assert.equal(await hasUnsyncedChanges({ database: a }), true);
    await runSync(api, a);
    assert.equal(await hasUnsyncedChanges({ database: a }), false);
    const checkpoint = await api.inject({
      method: 'GET',
      url: '/api/v1/sync/pull',
      query: { schemaVersion: '2' },
      headers,
    });
    assert.equal(checkpoint.json().timestamp, 2);

    await runSync(api, b);
    const copy = await b.get('students').find(created.id);
    assert.equal(copy._getRaw('full_name'), 'Local Student');
    assert.equal(copy._getRaw('monthly_fee_minor'), 129925);

    await b.write(() => copy.update((row) => row._setRaw('status', 'archived')));
    await runSync(api, b);
    await runSync(api, a);
    assert.equal((await a.get('students').find(created.id))._getRaw('status'), 'archived');
  } finally {
    await api.close();
    await pg.close();
  }
});

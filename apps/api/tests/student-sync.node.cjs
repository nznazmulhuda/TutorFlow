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
const { schemaMigrations, createTable } = requireMobile('@nozbe/watermelondb/Schema/migrations');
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
      migrations: schemaMigrations({
        migrations: [
          {
            toVersion: 2,
            steps: ['guardians', 'student_guardians'].map((name) =>
              createTable({
                name,
                columns: schema.tables[name].columnArray,
              }),
            ),
          },
        ],
      }),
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
async function runSync(api, database, simulateLostResponse = false, guard = null) {
  const transport = {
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
  };
  if (guard) await guard.synchronize(transport);
  else await synchronize({ database, ...transport });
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

test('explicit student conflict choice never blocks an unrelated record or prompts for equal data', async () => {
  const [{ createServer }, { createSyncRepository }, { protectStudentSync }] = await Promise.all([
    import('../src/app.ts'),
    import('../src/sync/repository.ts'),
    import('../../mobile/src/sync/student-conflicts.ts'),
  ]);
  const pg = new PGlite();
  const db = drizzle(pg);
  const api = createServer({
    sync: createSyncRepository({
      transaction: (run) => db.transaction((tx) => run((query) => tx.execute(query))),
    }),
    verifyIdToken: async () => ({ uid: 'fixture-user', emailVerified: true }),
  });
  const online = client('conflict-online');
  const offline = client('conflict-offline');
  const guard = protectStudentSync(offline);
  const edit = async (database, id, field, value) =>
    database.write(async () =>
      (await database.get('students').find(id)).update((row) => row._setRaw(field, value)),
    );
  const make = async (database, name) =>
    database.write(() =>
      database.get('students').create((row) => {
        row._setRaw('full_name', name);
        row._setRaw('status', 'active');
      }),
    );
  try {
    await migrate(db, { migrationsFolder: resolve(__dirname, '../drizzle') });
    await pg.exec("INSERT INTO users (id, display_name) VALUES ('fixture-user', 'Fixture Tutor')");
    const target = await make(online, 'Fixture student');
    await runSync(api, online);
    await runSync(api, offline, false, guard);
    await edit(offline, target.id, 'notes', 'Offline notes');
    const unrelated = await make(offline, 'Unrelated new student');
    await edit(online, target.id, 'notes', 'Cloud notes');
    await runSync(api, online);
    await runSync(api, offline, false, guard);
    assert.equal((await offline.get('students').find(target.id))._getRaw('notes'), 'Offline notes');
    assert.equal(await hasUnsyncedChanges({ database: offline }), true);
    await runSync(api, online);
    assert.equal(
      (await online.get('students').find(unrelated.id))._getRaw('full_name'),
      'Unrelated new student',
    );
    assert.equal((await online.get('students').find(target.id))._getRaw('notes'), 'Cloud notes');
    const [conflict] = await protectStudentSync(offline).list();
    assert.equal(conflict.id, target.id);
    assert.deepEqual(conflict.differences, [
      { field: 'notes', label: 'Notes', local: 'Offline notes', cloud: 'Cloud notes' },
    ]);
    assert.equal(await guard.resolve(conflict, 'local'), true);
    await runSync(api, offline, false, guard);
    await runSync(api, online);
    assert.equal((await online.get('students').find(target.id))._getRaw('notes'), 'Offline notes');

    await edit(offline, target.id, 'notes', 'A different device edit');
    await edit(online, target.id, 'notes', 'A newer cloud edit');
    await runSync(api, online);
    await runSync(api, offline, false, guard);
    const previouslyViewed = (await guard.list())[0];
    await edit(offline, target.id, 'notes', 'Edited while the choice was open');
    assert.equal(await guard.resolve(previouslyViewed, 'cloud'), false);
    assert.equal((await guard.list())[0].differences[0].local, 'Edited while the choice was open');
    assert.equal(await guard.resolve((await guard.list())[0], 'cloud'), true);
    await runSync(api, offline, false, guard);
    assert.equal(
      (await offline.get('students').find(target.id))._getRaw('notes'),
      'A newer cloud edit',
    );
    assert.equal(await hasUnsyncedChanges({ database: offline }), false);

    for (const device of [online, offline]) await edit(device, target.id, 'notes', 'Equal version');
    await runSync(api, online);
    await runSync(api, offline, false, guard);
    assert.deepEqual(await guard.list(), []);

    const guardian = await online.write(() =>
      online.get('guardians').create((row) => {
        row._setRaw('full_name', 'Fixture guardian');
        row._setRaw('phone', '01700000001');
      }),
    );
    await runSync(api, online);
    await runSync(api, offline, false, guard);
    const editGuardian = (database, phone) =>
      database.write(async () =>
        (await database.get('guardians').find(guardian.id)).update((row) =>
          row._setRaw('phone', phone),
        ),
      );
    await editGuardian(offline, '01700000002');
    const independent = await make(offline, 'Independent student during guardian review');
    await editGuardian(online, '01700000003');
    await runSync(api, online);
    await runSync(api, offline, false, guard);
    const [guardianConflict] = await guard.list();
    assert.equal(guardianConflict.table, 'guardians');
    assert.equal(guardianConflict.id, guardian.id);
    assert.deepEqual(guardianConflict.differences, [
      { field: 'phone', label: 'Phone', local: '01700000002', cloud: '01700000003' },
    ]);
    await runSync(api, online);
    assert.equal(
      (await online.get('students').find(independent.id))._getRaw('full_name'),
      'Independent student during guardian review',
    );
    assert.equal((await online.get('guardians').find(guardian.id))._getRaw('phone'), '01700000003');
    assert.equal(await guard.resolve(guardianConflict, 'cloud'), true);
    await runSync(api, offline, false, guard);
    assert.equal(
      (await offline.get('guardians').find(guardian.id))._getRaw('phone'),
      '01700000003',
    );
    assert.equal(await hasUnsyncedChanges({ database: offline }), false);
    await editGuardian(online, '01700000004');
    await editGuardian(offline, '01700000004');
    await runSync(api, online);
    await runSync(api, offline, false, guard);
    assert.deepEqual(await guard.list(), []);
  } finally {
    await api.close();
    await pg.close();
  }
});

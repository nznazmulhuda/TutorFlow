// Two real Watermelon clients and Fastify with isolated, synthetic PostgreSQL data.
const assert = require('node:assert/strict');
const { test } = require('node:test');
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

function fixtureClient(collection, name) {
  const table = tableSchema({
    name: collection,
    columns: [
      { name: 'student_id', type: 'string', isIndexed: true },
      { name: 'snapshot', type: 'string' },
    ],
  });
  class Fixture extends Model {
    static table = collection;
  }
  return new Database({
    adapter: new LokiAdapter({
      schema: appSchema({ version: 1, tables: [table] }),
      dbName: name,
      useWebWorker: false,
      useIncrementalIndexedDB: true,
      _testLokiAdapter: new LokiMemoryAdapter(),
      extraLokiOptions: { autosave: false },
    }),
    modelClasses: [Fixture],
  });
}

test('academics: offline local write, interrupted push, retry and tenant-safe pull', async () => {
  const [{ createServer }, { createAcademicSyncRepository }, { createAcademicTransport }] =
    await Promise.all([
      import('../src/app.ts'),
      import('../src/sync/academic-repository.ts'),
      import('../../mobile/src/sync/academic-transport.ts'),
    ]);
  const pg = new PGlite();
  const connection = drizzle(pg);
  const api = createServer({
    academicSync: createAcademicSyncRepository({
      transaction: (run) => connection.transaction((tx) => run((query) => tx.execute(query))),
    }),
    verifyIdToken: async (token) => ({
      uid: token.startsWith('other.') ? 'other-tutor' : 'tester',
      emailVerified: true,
    }),
  });
  const fixtures = [
    [
      'local_homework',
      {
        studentId: 's1',
        title: 'Practice',
        instructions: '',
        dueOn: null,
        status: 'assigned',
        addedAt: 1,
      },
    ],
    [
      'local_syllabus',
      { studentId: 's1', subject: 'Physics', topic: 'Motion', status: 'planned', addedAt: 1 },
    ],
    [
      'local_exams',
      {
        studentId: 's1',
        subject: 'Physics',
        title: 'Quick quiz',
        heldOn: '2026-12-09',
        maxHundredths: 1000,
        result: null,
      },
    ],
  ];
  let loseAcknowledgement = false;
  const request = async (url, opts) => {
    const resolved = new URL(url);
    const response = await api.inject({
      url: resolved.pathname + resolved.search,
      method: opts.method,
      headers: opts.headers,
      payload: opts.body,
    });
    if (opts.method === 'POST' && response.statusCode === 204 && loseAcknowledgement) {
      loseAcknowledgement = false;
      throw new Error('Lost acknowledgement after PostgreSQL commit');
    }
    return new Response(response.statusCode === 204 ? null : response.body, {
      status: response.statusCode,
    });
  };
  try {
    await migrate(connection, { migrationsFolder: resolve(__dirname, '../drizzle') });
    await pg.exec(`
      INSERT INTO users(id, display_name) VALUES ('tester', 'Synthetic'), ('other-tutor', 'Synthetic Other');
      INSERT INTO students(tutor_id, id, full_name) VALUES ('tester', 's1', 'Synthetic Student');
    `);
    for (const [scope, data] of fixtures) {
      const a = fixtureClient(scope, 'ac-a-' + scope);
      const b = fixtureClient(scope, 'ac-b-' + scope);
      const other = fixtureClient(scope, 'ac-other-' + scope);
      const sync = (database, uid = 'same') =>
        synchronize({
          database,
          ...createAcademicTransport(
            'https://fixture.example',
            scope,
            async () => uid + '.example.test',
            new AbortController().signal,
            request,
          ),
        });

      const local = await a.write(() =>
        a.get(scope).create((item) => {
          item._setRaw('student_id', 's1');
          item._setRaw('snapshot', JSON.stringify(data));
        }),
      );
      assert.equal(await hasUnsyncedChanges({ database: a }), true);
      assert.deepEqual(JSON.parse((await a.get(scope).find(local.id))._getRaw('snapshot')), data);
      const pre = await pg.query(
        'SELECT count(*)::int AS count FROM academic_sync_entries WHERE collection = $1',
        [scope],
      );
      assert.equal(pre.rows[0].count, 0);
      loseAcknowledgement = true;
      await assert.rejects(() => sync(a), /Lost acknowledgement/);
      assert.equal(await hasUnsyncedChanges({ database: a }), true);
      await sync(a);
      await sync(b);
      await sync(other, 'other');
      assert.equal(await hasUnsyncedChanges({ database: a }), false);
      assert.deepEqual(JSON.parse((await b.get(scope).find(local.id))._getRaw('snapshot')), data);
      assert.equal((await other.get(scope).query().fetch()).length, 0);
      const end = await pg.query(
        'SELECT count(*)::int AS count FROM academic_sync_entries WHERE collection = $1',
        [scope],
      );
      assert.equal(end.rows[0].count, 1);
    }
  } finally {
    await api.close();
    await pg.close();
  }
});

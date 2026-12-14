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
const { hasUnsyncedChanges } = requireMobile('@nozbe/watermelondb/sync');
const { LokiMemoryAdapter } = createRequire(requireMobile.resolve('@nozbe/watermelondb'))('lokijs');

const collections = ['batches', 'batch_members', 'teacher_details'];
function client(name) {
  return new Database({
    adapter: new LokiAdapter({
      schema: appSchema({
        version: 2,
        tables: collections.map((table) =>
          tableSchema({ name: table, columns: [{ name: 'snapshot', type: 'string' }] }),
        ),
      }),
      dbName: name,
      useWebWorker: false,
      useIncrementalIndexedDB: true,
      _testLokiAdapter: new LokiMemoryAdapter(),
      extraLokiOptions: { autosave: false },
    }),
    modelClasses: collections.map(
      (table) =>
        class Fixture extends Model {
          static table = table;
        },
    ),
  });
}
const create = (db, table, id, value) =>
  db.write(() =>
    db.get(table).create((record) => {
      record._raw.id = id;
      record._setRaw('snapshot', JSON.stringify(value));
    }),
  );
const edit = (db, table, id, value) =>
  db.write(async () =>
    (await db.get(table).find(id)).update((record) =>
      record._setRaw('snapshot', JSON.stringify(value)),
    ),
  );
const read = async (db, table, id) =>
  JSON.parse((await db.get(table).find(id))._getRaw('snapshot'));

const terms = (amountMinor) => ({
  payment: { kind: 'calendar-month', amountMinor },
  timing: { type: 'fixed', weekdays: [1, 3], startTime: '08:00', durationMinutes: 60 },
  countAbsent: true,
});
const batch = (amountMinor) => ({
  name: 'Class 8 Math',
  startsOn: '2026-10-01',
  endsOn: null,
  terms: terms(amountMinor),
});

test('batches, members and the teacher profile sync both ways with retries and edits', async () => {
  const [
    { createServer },
    { createWorkspaceSyncRepository },
    { createWorkspaceTransport },
    { localAcademicSync },
  ] = await Promise.all([
    import('../src/app.ts'),
    import('../src/sync/workspace-repository.ts'),
    import('../../mobile/src/sync/workspace-transport.ts'),
    import('../../mobile/src/sync/academic-store.ts'),
  ]);
  const pg = new PGlite();
  const orm = drizzle(pg);
  const api = createServer({
    verifyIdToken: async (token) => ({ uid: token.split('.')[0], emailVerified: true }),
    workspaceSync: createWorkspaceSyncRepository({
      transaction: (run) => orm.transaction((tx) => run((query) => tx.execute(query))),
    }),
  });
  let online = false;
  let loseAck = true;
  let beforePush;
  const request = async (url, options) => {
    if (!online) throw new Error('Offline fixture');
    if (options.method === 'POST' && beforePush) {
      const task = beforePush;
      beforePush = undefined;
      await task();
    }
    const { pathname, search } = new URL(url);
    const response = await api.inject({
      url: pathname + search,
      method: options.method,
      headers: options.headers,
      payload: options.body,
    });
    if (options.method === 'POST' && response.statusCode === 204 && loseAck) {
      loseAck = false;
      throw new Error('Lost acknowledgement');
    }
    return new Response(response.statusCode === 204 ? null : response.body, {
      status: response.statusCode,
    });
  };
  const sync = (database, tutor = 'owner') =>
    localAcademicSync(database)(
      createWorkspaceTransport(
        'https://tutorflow.example',
        async () => tutor + '.fixture.test',
        new AbortController().signal,
        request,
      ),
    );
  const a = client('workspace-a');
  const b = client('workspace-b');
  const other = client('workspace-other');
  try {
    await migrate(orm, { migrationsFolder: resolve(__dirname, '../drizzle') });
    await pg.exec(
      "INSERT INTO users(id, display_name) VALUES ('owner','Fixture'),('other','Other')",
    );
    await create(a, 'batches', 'batch-1', batch(200000));
    // Early memberships used this id shape.
    await create(a, 'batch_members', 'student-1:batch-1', {
      studentId: 'student-1',
      batchId: 'batch-1',
      joinedOn: '2026-10-01',
    });
    await create(a, 'batch_members', 'tuition-2', {
      id: 'tuition-2',
      studentId: 'student-2',
      title: 'Physics',
      joinedOn: '2026-10-05',
      terms: { ...terms(300000), timing: { type: 'flexible' }, classesPerMonth: 12 },
    });
    await create(a, 'teacher_details', 'profile', { name: 'Fixture Tutor', subjects: 'Math' });
    const reported = [];
    const original = console.error;
    console.error = (...args) => reported.push(args.join(' '));
    await assert.rejects(sync(a), /Offline fixture/);
    online = true;
    await assert.rejects(sync(a), /Lost acknowledgement/);
    assert.equal(await hasUnsyncedChanges({ database: a }), true);
    await sync(a);
    assert.equal(await hasUnsyncedChanges({ database: a }), false);

    await sync(b);
    // Pushed records come back on the next pull; that is not an error.
    await create(b, 'batches', 'batch-echo', batch(100000));
    await sync(b);
    reported.length = 0;
    await sync(b);
    console.error = original;
    assert.deepEqual(reported, []);
    await sync(other, 'other');
    for (const [table, count] of [
      ['batches', 2],
      ['batch_members', 2],
      ['teacher_details', 1],
    ]) {
      assert.equal(await b.get(table).query().fetchCount(), count);
      assert.equal(await other.get(table).query().fetchCount(), 0);
    }
    assert.equal((await read(b, 'batch_members', 'tuition-2')).terms.classesPerMonth, 12);

    // An edit on one device replaces the copy on the other.
    await edit(b, 'batches', 'batch-1', batch(250000));
    await sync(b);
    await sync(a);
    assert.equal((await read(a, 'batches', 'batch-1')).terms.payment.amountMinor, 250000);

    // The other device saves between this device's pull and push: refused once, then merged.
    await edit(a, 'batches', 'batch-1', batch(280000));
    await edit(b, 'teacher_details', 'profile', { name: 'Fixture Tutor', phone: '01700000000' });
    await edit(b, 'batches', 'batch-1', batch(260000));
    beforePush = () => sync(b);
    await assert.rejects(sync(a), (error) => error.status === 409);
    await sync(a);
    await sync(b);
    for (const db of [a, b]) {
      assert.equal((await read(db, 'batches', 'batch-1')).terms.payment.amountMinor, 280000);
      assert.equal((await read(db, 'teacher_details', 'profile')).phone, '01700000000');
      assert.equal(await hasUnsyncedChanges({ database: db }), false);
    }

    const headers = { authorization: 'Bearer owner.fixture.test' };
    const url = '/api/v1/sync/workspace/';
    const push = (changes) =>
      api.inject({
        method: 'POST',
        url: url + 'push',
        headers,
        payload: { lastPulledAt: 1, changes },
      });
    const row = { id: 'bad', snapshot: JSON.stringify({ ...batch(1), name: '' }) };
    const invalid = await push({ batches: { created: [row], updated: [], deleted: [] } });
    assert.equal(invalid.statusCode, 400);
    assert.equal((await api.inject({ url: url + 'pull?schemaVersion=2' })).statusCode, 401);
    const disabled = createServer({
      verifyIdToken: async () => ({ uid: 'owner', emailVerified: true }),
    });
    const off = await disabled.inject({ url: url + 'pull?schemaVersion=2', headers });
    assert.equal(off.statusCode, 503);
    await disabled.close();
  } finally {
    await api.close();
    await pg.close();
  }
});

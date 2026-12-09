const assert = require('node:assert/strict');
const { test } = require('node:test');
const { mkdtemp, readFile, rename, rm, stat, writeFile } = require('node:fs/promises');
const { tmpdir } = require('node:os');
const { resolve, join } = require('node:path');
const { createRequire } = require('node:module');
const { PGlite } = require('@electric-sql/pglite');
const { drizzle } = require('drizzle-orm/pglite');
const { migrate } = require('drizzle-orm/pglite/migrator');
const mobile = createRequire(resolve(__dirname, '../../mobile/package.json'));
const { Database, Model, appSchema, tableSchema } = mobile('@nozbe/watermelondb');
const LokiAdapter = mobile('@nozbe/watermelondb/adapters/lokijs').default;
const { synchronize, hasUnsyncedChanges } = mobile('@nozbe/watermelondb/sync');
// The vendored Loki build does not include its Node file adapter.
class FixtureFileAdapter {
  loadDatabase(path, callback) {
    void readFile(path, 'utf8').then(callback, (error) =>
      callback(error.code === 'ENOENT' ? null : error),
    );
  }
  saveDatabase(path, data, callback) {
    const temp = path + '.tmp';
    void writeFile(temp, data, { mode: 0o600 })
      .then(() => rename(temp, path))
      .then(() => callback(null), callback);
  }
  deleteDatabase(path, callback) {
    void rm(path, { force: true }).then(() => callback(), callback);
  }
}

function open(path, models, version) {
  const names = Object.keys(models);
  const adapter = new LokiAdapter({
    dbName: path,
    schema: appSchema({
      version,
      tables: names.map((name) =>
        tableSchema({
          name,
          columns: models[name].map((name) => ({ name, type: 'string' })),
        }),
      ),
    }),
    useWebWorker: false,
    useIncrementalIndexedDB: true,
    _testLokiAdapter: new FixtureFileAdapter(),
    extraLokiOptions: { autosave: false },
  });
  return new Database({
    adapter,
    modelClasses: names.map(
      (name) =>
        class Row extends Model {
          static table = name;
        },
    ),
  });
}
async function flush(database) {
  const loki = database.adapter.underlyingAdapter._driver.loki;
  await new Promise((resolve, reject) =>
    loki.saveDatabase((error) => (error ? reject(error) : resolve())),
  );
  loki.close();
}
async function write(database, table, id, columns) {
  return database.write(() =>
    database.get(table).create((row) => {
      row._raw.id = id;
      for (const [key, value] of Object.entries(columns)) row._setRaw(key, value);
    }),
  );
}

test('file-backed local records survive offline reopen, lost ACK, and a backend reopen', async () => {
  const [
    { createServer },
    { createAcademicSyncRepository },
    { createBillingSyncRepository },
    { createAcademicTransport },
    { createBillingTransport },
    { auditedStoreSync },
  ] = await Promise.all([
    import('../src/app.ts'),
    import('../src/sync/academic-repository.ts'),
    import('../src/sync/billing-repository.ts'),
    import('../../mobile/src/sync/academic-transport.ts'),
    import('../../mobile/src/sync/billing-transport.ts'),
    import('../../mobile/src/sync/audited-store.ts'),
  ]);
  const directory = await mkdtemp(join(tmpdir(), 'tutorflow-reopen-'));
  const homework = { local_homework: ['student_id', 'snapshot'] };
  const finance = {
    local_billing_plans: ['student_id', 'snapshot'],
    local_billing_invoices: ['student_id', 'snapshot'],
    local_billing_pauses: ['student_id', 'snapshot'],
    local_payment_ledger: ['student_id', 'snapshot'],
    local_tutor_expenses: ['snapshot'],
  };
  const pathFor = (name) => join(directory, name);
  let online = false;
  let loseAcknowledgement = true;
  let pg;
  let api;
  async function reopenServer(seed = false) {
    pg = new PGlite(pathFor('postgres'));
    const db = drizzle(pg);
    const connection = {
      transaction: (run) => db.transaction((tx) => run((query) => tx.execute(query))),
    };
    if (seed) {
      await migrate(db, { migrationsFolder: resolve(__dirname, '../drizzle') });
      await pg.exec(`
        INSERT INTO users(id,display_name) VALUES ('owner','Fixture'),('other','Other');
        INSERT INTO students(tutor_id,id,full_name) VALUES ('owner','student-1','Fixture Student');
      `);
    }
    api = createServer({
      academicSync: createAcademicSyncRepository(connection),
      billingSync: createBillingSyncRepository(connection),
      verifyIdToken: async (token) => ({
        uid: token.startsWith('other.') ? 'other' : 'owner',
        emailVerified: true,
      }),
    });
  }
  async function closeServer() {
    if (api) await api.close();
    api = undefined;
    if (pg) await pg.close();
    pg = undefined;
  }
  const request = async (url, options) => {
    if (!online) throw new Error('Offline restart fixture');
    const parsed = new URL(url);
    const result = await api.inject({
      url: parsed.pathname + parsed.search,
      method: options.method,
      headers: options.headers,
      payload: options.body,
    });
    if (options.method === 'POST' && result.statusCode === 204 && loseAcknowledgement) {
      loseAcknowledgement = false;
      throw new Error('Lost ACK before reopen');
    }
    return new Response(result.statusCode === 204 ? null : result.body, {
      status: result.statusCode,
    });
  };
  const homeworkSync = (database, account = 'owner') =>
    synchronize({
      database,
      ...createAcademicTransport(
        'https://fixture.example',
        'local_homework',
        async () => account + '.fixture.token',
        new AbortController().signal,
        request,
      ),
    });
  const billingSync = (database, account = 'owner') =>
    auditedStoreSync(database).synchronize(
      createBillingTransport(
        'https://fixture.example',
        async () => account + '.fixture.token',
        new AbortController().signal,
        request,
      ),
    );
  const academicsPath = pathFor('academics.data');
  const billingPath = pathFor('billing.data');
  try {
    await reopenServer(true);
    let academics = open(academicsPath, homework, 1);
    let billing = open(billingPath, finance, 4);
    await write(academics, 'local_homework', 'hw-reopen', {
      student_id: 'student-1',
      snapshot: JSON.stringify({
        studentId: 'student-1',
        title: 'Offline fixture',
        instructions: 'বাড়ির কাজ',
        dueOn: null,
        status: 'assigned',
        addedAt: 1000,
      }),
    });
    await write(billing, 'local_tutor_expenses', 'expense:transport', {
      snapshot: JSON.stringify({
        id: 'transport',
        kind: 'expense',
        on: '2025-06-01',
        category: 'travel',
        amountMinor: 17005,
        note: 'Fixture',
      }),
    });
    await assert.rejects(homeworkSync(academics), /Offline restart fixture/);
    await assert.rejects(billingSync(billing), /Offline restart fixture/);
    await flush(academics);
    await flush(billing);
    assert.ok((await stat(academicsPath)).size > 0);
    assert.ok((await stat(billingPath)).size > 0);
    academics = open(academicsPath, homework, 1);
    billing = open(billingPath, finance, 4);
    assert.equal(await hasUnsyncedChanges({ database: academics }), true);
    assert.equal(await hasUnsyncedChanges({ database: billing }), true);
    assert.equal(
      JSON.parse((await academics.get('local_homework').find('hw-reopen'))._getRaw('snapshot'))
        .instructions,
      'বাড়ির কাজ',
    );
    online = true;
    await assert.rejects(billingSync(billing), /Lost ACK before reopen/);
    await flush(billing);
    await closeServer();
    await reopenServer();
    billing = open(billingPath, finance, 4);
    assert.equal(await hasUnsyncedChanges({ database: billing }), true);
    await billingSync(billing);
    await homeworkSync(academics);
    assert.equal(await hasUnsyncedChanges({ database: academics }), false);
    assert.equal(await hasUnsyncedChanges({ database: billing }), false);
    const peer = open(pathFor('peer-finance.data'), finance, 4);
    const isolated = open(pathFor('other-finance.data'), finance, 4);
    const academicPeer = open(pathFor('peer-academics.data'), homework, 1);
    await Promise.all([
      billingSync(peer),
      billingSync(isolated, 'other'),
      homeworkSync(academicPeer),
    ]);
    assert.equal(await peer.get('local_tutor_expenses').query().fetchCount(), 1);
    assert.equal(await isolated.get('local_tutor_expenses').query().fetchCount(), 0);
    assert.equal(await academicPeer.get('local_homework').query().fetchCount(), 1);
    for (const database of [academics, billing, peer, isolated, academicPeer])
      await flush(database);
  } finally {
    await closeServer();
    await rm(directory, { recursive: true, force: true });
  }
});

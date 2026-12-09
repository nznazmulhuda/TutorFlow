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

const student = [['student_id'], ['snapshot']];
const columns = {
  local_billing_plans: student,
  local_billing_invoices: student,
  local_billing_pauses: student,
  local_payment_ledger: student,
  local_tutor_expenses: [['snapshot']],
};
function client(name) {
  const collections = Object.keys(columns);
  return new Database({
    adapter: new LokiAdapter({
      schema: appSchema({
        version: 4,
        tables: collections.map((table) =>
          tableSchema({
            name: table,
            columns: columns[table].map(([name, type = 'string']) => ({ name, type })),
          }),
        ),
      }),
      dbName: name,
      useWebWorker: false,
      useIncrementalIndexedDB: true,
      _testLokiAdapter: new LokiMemoryAdapter(),
      extraLokiOptions: { autosave: false },
    }),
    modelClasses: collections.map(
      (name) =>
        class Fixture extends Model {
          static table = name;
        },
    ),
  });
}
async function write(db, name, fields) {
  return db.write(() =>
    db.get(name).create((record) => {
      for (const [key, value] of Object.entries(fields))
        if (key === 'id') record._raw.id = value;
        else record._setRaw(key, value);
    }),
  );
}

test('billing v4: offline replay includes ledger dependencies and atomic expense correction', async () => {
  const [
    { createServer },
    { createBillingSyncRepository },
    { createBillingTransport },
    { auditedStoreSync },
    { invoicesThrough },
  ] = await Promise.all([
    import('../src/app.ts'),
    import('../src/sync/billing-repository.ts'),
    import('../../mobile/src/sync/billing-transport.ts'),
    import('../../mobile/src/sync/audited-store.ts'),
    import('@tutorflow/validation'),
  ]);
  const pg = new PGlite();
  const db = drizzle(pg);
  const verifyIdToken = async (token) => ({
    uid: token.startsWith('other.') ? 'other' : 'owner',
    emailVerified: !token.startsWith('unverified.'),
  });
  const api = createServer({
    verifyIdToken,
    billingSync: createBillingSyncRepository({
      transaction: (run) => db.transaction((tx) => run((query) => tx.execute(query))),
    }),
  });
  const disabled = createServer({ verifyIdToken });
  const a = client('billing-a');
  const b = client('billing-b');
  const other = client('billing-other');
  const adapters = new WeakMap([a, b, other].map((db) => [db, auditedStoreSync(db)]));
  let online = false;
  let loseAck = true;
  const request = async (url, options) => {
    if (!online) throw new Error('Offline fixture');
    const parsed = new URL(url);
    const response = await api.inject({
      url: parsed.pathname + parsed.search,
      method: options.method,
      headers: options.headers,
      payload: options.body,
    });
    if (options.method === 'POST' && response.statusCode !== 204)
      throw new Error('Fixture push failed: ' + response.statusCode + ' ' + response.body);
    if (options.method === 'POST' && response.statusCode === 204 && loseAck) {
      loseAck = false;
      throw new Error('Lost billing acknowledgement');
    }
    return new Response(response.statusCode === 204 ? null : response.body, {
      status: response.statusCode,
    });
  };
  const sync = (database, token = 'owner') =>
    adapters
      .get(database)
      .synchronize(
        createBillingTransport(
          'https://tutorflow.example',
          async () => token + '.fixture.test',
          new AbortController().signal,
          request,
        ),
      );
  try {
    await migrate(db, { migrationsFolder: resolve(__dirname, '../drizzle') });
    await pg.exec(`
      INSERT INTO users(id, display_name) VALUES ('owner','Fixture'),('other','Other');
      INSERT INTO students(tutor_id,id,full_name) VALUES ('owner','test-student','Fixture Student');
    `);
    const student_id = 'test-student';
    const version = {
      kind: 'calendar-month',
      versionId: 'monthly',
      startsOn: '2025-01-01',
      dueAfterDays: 3,
      amountMinor: 200000,
    };
    const invoice = invoicesThrough(student_id, [version], [], [], '2025-01-31')[0];
    await write(a, 'local_billing_plans', { student_id, snapshot: JSON.stringify(version) });
    await write(a, 'local_billing_pauses', {
      id: 'pause:' + student_id + ':pause',
      student_id,
      snapshot: JSON.stringify({
        id: 'pause',
        studentId: student_id,
        startsOn: '2025-02-03',
        endsOn: '2025-02-05',
        reason: 'Fixture',
      }),
    });
    await write(a, 'local_billing_invoices', {
      id: student_id + ':' + invoice.key,
      student_id,
      snapshot: JSON.stringify(invoice),
    });
    const entries = [
      {
        id: 'source',
        on: '2025-02-02',
        kind: 'payment',
        amountMinor: 15000,
        method: 'Cash',
        allocations: [],
      },
      {
        id: 'allocate',
        on: '2025-02-02',
        kind: 'advance-allocation',
        paymentId: 'source',
        invoiceKey: invoice.key,
        amountMinor: 5000,
      },
    ];
    for (const entry of entries)
      await write(a, 'local_payment_ledger', {
        id: 'ledger:' + student_id + ':' + entry.id,
        student_id,
        snapshot: JSON.stringify({ ...entry, studentId: student_id }),
      });
    for (const event of [
      { id: 'travel', kind: 'expense', category: 'travel', amountMinor: 13000 },
      { id: 'corr_undo', kind: 'reversal', expenseId: 'travel', reason: 'Fixture correction' },
      { id: 'corr_new', kind: 'expense', category: 'travel', amountMinor: 11000 },
    ])
      await write(a, 'local_tutor_expenses', {
        id: 'expense:' + event.id,
        snapshot: JSON.stringify({ ...event, on: '2025-02-07' }),
      });
    await assert.rejects(sync(a), /Offline fixture/);
    assert.equal(await hasUnsyncedChanges({ database: a }), true);
    online = true;
    await assert.rejects(sync(a), /Lost billing acknowledgement/);
    assert.equal(await hasUnsyncedChanges({ database: a }), true);
    await sync(a);
    await sync(b);
    await sync(other, 'other');
    assert.equal(await hasUnsyncedChanges({ database: a }), false);
    for (const name of Object.keys(columns)) {
      const count = name === 'local_tutor_expenses' ? 3 : name === 'local_payment_ledger' ? 2 : 1;
      assert.equal(await a.get(name).query().fetchCount(), count);
      assert.equal(await b.get(name).query().fetchCount(), count);
      assert.equal(await other.get(name).query().fetchCount(), 0);
    }
    const stored = await pg.query(
      'select count(*)::int as count from billing_expense_sync_entries',
    );
    assert.deepEqual(stored.rows, [{ count: 3 }]);
    const tooMany = Array.from({ length: 751 }, (_, index) => ({
      id: 'expense:excess' + index,
      snapshot: JSON.stringify({
        id: 'excess' + index,
        kind: 'expense',
        on: '2025-01-03',
        category: 'other',
        amountMinor: 10,
      }),
    }));
    const noChanges = { created: [], updated: [], deleted: [] };
    const exceeded = await api.inject({
      method: 'POST',
      url: '/api/v1/sync/billing/push',
      headers: { authorization: 'Bearer owner.fixture.test' },
      payload: {
        lastPulledAt: 1,
        changes: {
          local_billing_plans: noChanges,
          local_billing_pauses: noChanges,
          local_billing_invoices: noChanges,
          local_tutor_expenses: { ...noChanges, created: tooMany },
        },
      },
    });
    assert.equal(exceeded.statusCode, 413);
    const unchanged = await pg.query(
      'select count(*)::int as count from billing_expense_sync_entries',
    );
    assert.deepEqual(unchanged.rows, [{ count: 3 }]);
    const route = '/api/v1/sync/billing/pull';
    const headers = { authorization: 'Bearer owner.fixture.test' };
    assert.equal((await api.inject({ url: route + '?schemaVersion=3', headers })).statusCode, 400);
    assert.equal((await api.inject({ url: route + '?schemaVersion=4' })).statusCode, 401);
    assert.equal(
      (
        await api.inject({
          url: route + '?schemaVersion=3',
          headers: { authorization: 'Bearer unverified.fixture.test' },
        })
      ).statusCode,
      403,
    );
    assert.equal(
      (await disabled.inject({ url: route + '?schemaVersion=4', headers })).statusCode,
      503,
    );
  } finally {
    await disabled.close();
    await api.close();
    await pg.close();
  }
});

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

const columns = {
  weekly_schedules: [['student_id'], ['timezone'], ['rule']],
  class_replacements: [['occurrence_key'], ['details']],
  class_attendance: [['occurrence_key'], ['starts_at', 'number'], ['snapshot']],
};
function client(name) {
  const collections = Object.keys(columns);
  return new Database({
    adapter: new LokiAdapter({
      schema: appSchema({
        version: 3,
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
      for (const [key, value] of Object.entries(fields)) record._setRaw(key, value);
    }),
  );
}

test('scheduling v3: offline queue, lost acknowledgement, all collections round trip and tenant isolation', async () => {
  const [
    { createServer },
    { createWeeklyScheduleSyncRepository },
    { createSchedulingTransport },
    { auditedStoreSync },
    { weeklyOccurrences, replacementOccurrence },
  ] = await Promise.all([
    import('../src/app.ts'),
    import('../src/sync/weekly-schedule-repository.ts'),
    import('../../mobile/src/sync/scheduling-transport.ts'),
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
    schedulingSync: createWeeklyScheduleSyncRepository({
      transaction: (run) => db.transaction((tx) => run((query) => tx.execute(query))),
    }),
  });
  const disabled = createServer({ verifyIdToken });
  const a = client('scheduling-a');
  const b = client('scheduling-b');
  const other = client('scheduling-other');
  const stale = client('scheduling-stale');
  const adapters = new WeakMap([a, b, other, stale].map((db) => [db, auditedStoreSync(db)]));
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
    if (options.method === 'POST' && response.statusCode === 204 && loseAck) {
      loseAck = false;
      throw new Error('Lost scheduling acknowledgement');
    }
    return new Response(response.statusCode === 204 ? null : response.body, {
      status: response.statusCode,
    });
  };
  const sync = (database, token = 'owner') =>
    adapters
      .get(database)
      .synchronize(
        createSchedulingTransport(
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
    const zone = 'Asia/Dhaka';
    const rule = {
      title: 'Fixture Schedule',
      weekdays: [4],
      startTime: '14:00',
      durationMinutes: 45,
      travelBufferMinutes: 15,
      startsOn: '2025-01-02',
      endsOn: null,
    };
    const original = weeklyOccurrences(rule, '2025-01-02', '2025-01-02', zone).occurrences[0];
    const replacement = replacementOccurrence(
      { localDate: '2025-01-03', startTime: '14:00' },
      rule,
      zone,
    );
    const schedule = await write(a, 'weekly_schedules', {
      student_id: 'test-student',
      timezone: zone,
      rule: JSON.stringify(rule),
    });
    const occurrence_key = schedule.id + ':' + original.localDate;
    await write(a, 'class_replacements', {
      occurrence_key,
      details: JSON.stringify({
        scheduleId: schedule.id,
        original,
        replacement,
        startTime: '14:00',
        kind: 'makeup',
      }),
    });
    await write(a, 'class_attendance', {
      occurrence_key,
      starts_at: replacement.startsAt,
      snapshot: JSON.stringify({
        scheduleId: schedule.id,
        studentId: 'test-student',
        studentName: 'Fixture Student',
        title: rule.title,
        timezone: zone,
        localDate: replacement.localDate,
        originalLocalDate: original.localDate,
        startsAt: replacement.startsAt,
        endsAt: replacement.endsAt,
        recordedAt: replacement.endsAt,
        outcome: {
          status: 'completed',
          actualDurationMinutes: 45,
          topic: 'Fixture',
          notes: '',
          homework: '',
        },
      }),
    });
    await assert.rejects(sync(a), /Offline fixture/);
    assert.equal(await hasUnsyncedChanges({ database: a }), true);
    online = true;
    await assert.rejects(sync(a), /Lost scheduling acknowledgement/);
    assert.equal(await hasUnsyncedChanges({ database: a }), true);
    await sync(a);
    await sync(b);
    await sync(other, 'other');
    assert.equal(await hasUnsyncedChanges({ database: a }), false);
    for (const name of Object.keys(columns)) {
      assert.equal(await a.get(name).query().fetchCount(), 1);
      assert.equal(await b.get(name).query().fetchCount(), 1);
      assert.equal(await other.get(name).query().fetchCount(), 0);
    }
    const incoming = (await b.get('class_attendance').query().fetch())[0]._raw;
    await write(stale, 'class_attendance', {
      occurrence_key: incoming.occurrence_key,
      starts_at: incoming.starts_at,
      snapshot: JSON.stringify({
        ...JSON.parse(incoming.snapshot),
        outcome: {
          status: 'absent',
          notes: 'Local fixture should not be overwritten',
        },
      }),
    });
    await assert.rejects(sync(stale), /different record already exists/);
    assert.equal(await hasUnsyncedChanges({ database: stale }), true);
    const remaining = await stale.get('class_attendance').query().fetch();
    assert.equal(remaining.length, 1);
    assert.equal(JSON.parse(remaining[0]._raw.snapshot).outcome.status, 'absent');
    assert.equal(await stale.get('weekly_schedules').query().fetchCount(), 0);
    const rows = await pg.query(
      'select collection, count(*)::int as count from schedule_occurrence_sync_entries group by collection order by collection',
    );
    assert.deepEqual(rows.rows, [
      { collection: 'class_attendance', count: 1 },
      { collection: 'class_replacements', count: 1 },
    ]);
    const route = '/api/v1/sync/scheduling/pull';
    const headers = { authorization: 'Bearer owner.fixture.test' };
    assert.equal((await api.inject({ url: route + '?schemaVersion=2', headers })).statusCode, 400);
    assert.equal((await api.inject({ url: route + '?schemaVersion=3' })).statusCode, 401);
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
      (await disabled.inject({ url: route + '?schemaVersion=3', headers })).statusCode,
      503,
    );
  } finally {
    await disabled.close();
    await api.close();
    await pg.close();
  }
});

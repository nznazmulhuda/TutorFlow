// Integration proof only. The in-memory server is never used by the API entry point.
const assert = require('node:assert/strict');
const test = require('node:test');
const { createRequire } = require('node:module');
const { resolve } = require('node:path');
const Fastify = require('fastify');

const mobileRequire = createRequire(resolve(__dirname, '../../mobile/package.json'));
const watermelon = mobileRequire('@nozbe/watermelondb');
const LokiAdapter = mobileRequire('@nozbe/watermelondb/adapters/lokijs').default;
const { synchronize, hasUnsyncedChanges } = mobileRequire('@nozbe/watermelondb/sync');
const { LokiMemoryAdapter } = createRequire(mobileRequire.resolve('@nozbe/watermelondb'))('lokijs');
const { Database, Model, appSchema, tableSchema } = watermelon;
const schema = appSchema({
  version: 1,
  tables: [tableSchema({ name: 'probe_events', columns: [{ name: 'label', type: 'string' }] })],
});

class Probe extends Model {
  static table = 'probe_events';
  get label() {
    return this._getRaw('label');
  }
  set label(label) {
    this._setRaw('label', label);
  }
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
    modelClasses: [Probe],
  });
}

function testServer() {
  const app = Fastify();
  const committed = new Map();
  let revision = 1;
  let refuseNextPush = false;

  app.get('/pull', async (request) => {
    const after = Number(request.query.after ?? 0);
    const delta = { created: [], updated: [], deleted: [] };
    for (const item of committed.values()) {
      if (item.changed <= after) continue;
      if (item.deleted) {
        if (after) delta.deleted.push(item.id);
      } else {
        const { id, label } = item;
        delta.updated.push({ id, label });
      }
    }
    return { changes: { probe_events: delta }, timestamp: revision };
  });

  app.post('/push', async (request, reply) => {
    if (refuseNextPush) {
      refuseNextPush = false;
      return reply.code(503).send();
    }
    const delta = request.body?.changes?.probe_events;
    if (!delta) return reply.code(400).send();
    for (const { id, label } of [...delta.created, ...delta.updated]) {
      const existing = committed.get(id);
      if (existing && !existing.deleted && existing.label === label) continue;
      const rev = ++revision;
      committed.set(id, { id, label, changed: rev, created: existing?.created ?? rev });
    }
    for (const id of delta.deleted) {
      const existing = committed.get(id);
      if (existing && !existing.deleted) {
        committed.set(id, { ...existing, deleted: true, changed: ++revision });
      }
    }
    return reply.code(204).send();
  });

  return {
    app,
    failNextPush: () => {
      refuseNextPush = true;
    },
  };
}

const items = (db) => db.get('probe_events');

function sync(db, app) {
  return synchronize({
    database: db,
    sendCreatedAsUpdated: true,
    pullChanges: async ({ lastPulledAt }) =>
      (await app.inject({ method: 'GET', url: '/pull?after=' + (lastPulledAt ?? 0) })).json(),
    pushChanges: async ({ changes, lastPulledAt }) => {
      const response = await app.inject({
        method: 'POST',
        url: '/push',
        payload: { changes, lastPulledAt },
      });
      if (response.statusCode !== 204) throw new Error('Compatibility sync push failed');
    },
  });
}

test('WatermelonDB queues changes across failed push and syncs two clients through Fastify', async () => {
  const first = client('probe-a');
  const second = client('probe-b');
  const { app, failNextPush } = testServer();
  try {
    const row = await first.write(() =>
      items(first).create((entry) => {
        entry.label = 'Offline';
      }),
    );
    failNextPush();
    await assert.rejects(sync(first, app), /Compatibility sync push failed/);
    assert.equal(await hasUnsyncedChanges({ database: first }), true);
    await sync(first, app);
    await sync(first, app); // No duplicate write on a replayed sync.
    assert.equal(await hasUnsyncedChanges({ database: first }), false);
    await sync(second, app);
    assert.equal(await items(second).query().fetchCount(), 1);
    assert.equal((await items(second).find(row.id)).label, 'Offline');

    await first.write(() =>
      row.update((entry) => {
        entry.label = 'Updated';
      }),
    );
    await sync(first, app);
    await sync(second, app);
    assert.equal((await items(second).find(row.id)).label, 'Updated');

    await first.write(() => row.markAsDeleted());
    await sync(first, app);
    await sync(second, app);
    assert.equal(await items(second).query().fetchCount(), 0);
  } finally {
    await app.close();
  }
});

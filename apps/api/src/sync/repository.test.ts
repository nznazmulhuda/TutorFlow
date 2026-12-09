import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { createServer } from '../app.ts';
import { createSyncRepository } from './repository.ts';
import type { StudentWire, SyncPush } from '@tutorflow/validation';

const pg = new PGlite();
const db = drizzle(pg);
const sync = createSyncRepository({
  transaction: (run) => db.transaction((tx) => run((query) => tx.execute(query))),
});
const api = createServer({
  sync,
  browserOrigin: 'http://localhost:8081',
  verifyIdToken: async (token) => ({
    uid: token.startsWith('b.') ? 'tutor-b' : 'tutor-a',
    emailVerified: !token.startsWith('unverified.'),
  }),
});

const student: StudentWire = {
  id: 'student1',
  full_name: 'Fixture Student',
  status: 'active',
  phone: null,
  institution: null,
  grade: null,
  address: null,
  enrollment_date: null,
  monthly_fee_minor: 120000,
  notes: null,
};
function batch(lastPulledAt: number): SyncPush {
  return {
    lastPulledAt,
    changes: {
      students: { created: [], updated: [], deleted: [] },
      guardians: { created: [], updated: [], deleted: [] },
      student_guardians: { created: [], updated: [], deleted: [] },
    },
  };
}
const bearer = (tutor = 'a') => ({ authorization: `Bearer ${tutor}.demo.test` });
const pull = (at = 0, tutor = 'a') =>
  api.inject({
    method: 'GET',
    url: '/api/v1/sync/pull',
    query: { lastPulledAt: String(at), schemaVersion: '2' },
    headers: bearer(tutor),
  });
const push = (payload: SyncPush, tutor = 'a') =>
  api.inject({
    method: 'POST',
    url: '/api/v1/sync/push',
    payload,
    headers: bearer(tutor),
  });

beforeAll(async () => {
  await migrate(db, {
    migrationsFolder: fileURLToPath(new URL('../../drizzle/', import.meta.url)),
  });
  await pg.exec(
    "INSERT INTO users (id, display_name) VALUES ('tutor-a', 'Fixture A'), ('tutor-b', 'Fixture B')",
  );
}, 30_000);

afterAll(async () => {
  await api.close();
  await pg.close();
});

test('tenant-scoped batch, monotonic pull, exact retry, rollback, and tombstone persistence', async () => {
  const start = await pull();
  expect(start.statusCode).toBe(200);
  expect(start.json().timestamp).toBe(1);
  expect(start.headers['cache-control']).toBe('no-store');

  const initial = batch(1);
  initial.changes.students.created.push(student);
  initial.changes.guardians.created.push({
    id: 'guardian1',
    full_name: 'Fixture Guardian',
    phone: null,
  });
  initial.changes.student_guardians.created.push({
    id: 'link1',
    student_id: 'student1',
    guardian_id: 'guardian1',
    relationship: 'Parent',
  });
  expect((await push(initial)).statusCode).toBe(204);
  expect((await push(initial)).statusCode).toBe(204);
  const created = (await pull(1)).json();
  expect(created.timestamp).toBe(2);
  expect(created.changes.students.created).toEqual([student]);
  expect(created.changes.student_guardians.created).toHaveLength(1);
  expect((await pull(0, 'b')).json().changes.students.created).toEqual([]);

  const crossesTenant = batch(1);
  crossesTenant.changes.student_guardians.created.push({
    id: 'badlink',
    student_id: 'student1',
    guardian_id: 'guardian1',
    relationship: 'Parent',
  });
  expect((await push(crossesTenant, 'b')).statusCode).toBe(409);
  expect((await pull(0, 'b')).json().changes.student_guardians.created).toEqual([]);

  const update = batch(2);
  update.changes.students.updated.push({ ...student, full_name: 'Updated Student' });
  expect((await push(update)).statusCode).toBe(204);
  expect((await pull(2)).json().changes.students.updated[0].full_name).toBe('Updated Student');

  const conflict = batch(2);
  conflict.changes.students.created.push({ ...student, id: 'mustrollback' });
  conflict.changes.students.updated.push(student);
  expect((await push(conflict)).statusCode).toBe(409);
  expect((await pull(0)).json().changes.students.created.map((row: StudentWire) => row.id)).toEqual(
    ['student1'],
  );

  const remove = batch(3);
  remove.changes.student_guardians.deleted.push('link1');
  remove.changes.guardians.deleted.push('guardian1');
  expect((await push(remove)).statusCode).toBe(204);
  expect((await pull(3)).json().changes.guardians.deleted).toEqual(['guardian1']);
  expect((await pull(0)).json().changes.guardians.deleted).toEqual([]);
  const resurrection = batch(4);
  resurrection.changes.guardians.created.push(initial.changes.guardians.created[0]);
  expect((await push(resurrection)).statusCode).toBe(409);
  expect((await pull(0)).json().changes.guardians.created).toEqual([]);
});

test('rejects unverified sessions, unsupported schema and caller ownership', async () => {
  expect((await pull(0, 'unverified')).statusCode).toBe(403);
  expect(
    (
      await api.inject({
        method: 'GET',
        url: '/api/v1/sync/pull?schemaVersion=1',
        headers: bearer(),
      })
    ).statusCode,
  ).toBe(400);
  const payload = batch(1);
  const tainted = { ...student, tutor_id: 'tutor-b' };
  payload.changes.students.created.push(tainted);
  expect((await push(payload)).statusCode).toBe(400);
  const duplicate = batch(1);
  duplicate.changes.students.created.push(student);
  duplicate.changes.students.deleted.push(student.id);
  expect((await push(duplicate)).statusCode).toBe(400);
});

test('browser sync preflight grants only the configured origin and route method', async () => {
  const headers = {
    origin: 'http://localhost:8081',
    'access-control-request-method': 'POST',
    'access-control-request-headers': 'authorization, content-type',
  };
  const preflight = await api.inject({ method: 'OPTIONS', url: '/api/v1/sync/push', headers });
  expect(preflight.statusCode).toBe(204);
  expect(preflight.headers['access-control-allow-origin']).toBe(headers.origin);
  expect(preflight.headers['access-control-allow-methods']).toBe('POST');
  expect(
    (await api.inject({ method: 'OPTIONS', url: '/api/v1/sync/pull', headers })).statusCode,
  ).toBe(403);
  expect(
    (
      await api.inject({
        method: 'OPTIONS',
        url: '/api/v1/sync/push',
        headers: { ...headers, origin: 'https://other.example' },
      })
    ).statusCode,
  ).toBe(403);
});

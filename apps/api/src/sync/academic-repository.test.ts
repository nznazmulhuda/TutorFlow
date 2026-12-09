import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { createServer } from '../app.ts';
import { createAcademicSyncRepository } from './academic-repository.ts';
import { createSyncRepository, type SyncConnection } from './repository.ts';
import type { AcademicCollection, AcademicWire } from '@tutorflow/validation';

const pg = new PGlite();
const db = drizzle(pg);
const connection: SyncConnection = {
  transaction: (run) => db.transaction((tx) => run((query) => tx.execute(query))),
};
const api = createServer({
  sync: createSyncRepository(connection),
  academicSync: createAcademicSyncRepository(connection),
  verifyIdToken: async (token) => ({
    uid: token.startsWith('b.') ? 'tutor-b' : 'tutor-a',
    emailVerified: !token.startsWith('unverified.'),
  }),
});

const headers = (as = 'a') => ({ authorization: 'Bearer ' + as + '.demo.test' });
const id = 'student-a';
const homework = (key: string, status = 'assigned', student = id): AcademicWire => ({
  id: key,
  student_id: student,
  snapshot: JSON.stringify({
    studentId: student,
    title: 'Fixture task',
    instructions: '',
    dueOn: null,
    status,
    addedAt: 1,
  }),
});
const route = (name: string) => '/api/v1/sync/academic/' + name;
const pull = (collection: AcademicCollection, cursor = 0, as = 'a') =>
  api.inject({
    method: 'GET',
    url: route(collection) + '/pull',
    headers: headers(as),
    query: { schemaVersion: '1', lastPulledAt: String(cursor) },
  });
const push = (
  collection: AcademicCollection,
  cursor: number,
  changes: Partial<{ created: AcademicWire[]; updated: AcademicWire[]; deleted: string[] }>,
  as = 'a',
) =>
  api.inject({
    method: 'POST',
    url: route(collection) + '/push',
    headers: headers(as),
    payload: {
      lastPulledAt: cursor,
      changes: { created: [], updated: [], deleted: [], ...changes },
    },
  });
beforeAll(async () => {
  await migrate(db, {
    migrationsFolder: fileURLToPath(new URL('../../drizzle/', import.meta.url)),
  });
  await pg.exec(`
    INSERT INTO users (id, display_name) VALUES ('tutor-a','Fixture A'),('tutor-b','Fixture B');
    INSERT INTO students (tutor_id,id,full_name)
      VALUES ('tutor-a','student-a','Fixture A1'),('tutor-b','student-b','Fixture B1');
  `);
}, 30_000);
afterAll(async () => {
  await api.close();
  await pg.close();
});

test('homework retry and reconnect are idempotent; no state or names leak across accounts', async () => {
  const cursor = (await pull('local_homework')).json().timestamp;
  const row = homework('one');
  expect((await push('local_homework', cursor, { created: [row] })).statusCode).toBe(204);
  expect((await push('local_homework', cursor, { created: [row] })).statusCode).toBe(204);
  const result = (await pull('local_homework', cursor)).json();
  expect(result).toEqual({
    timestamp: cursor + 1,
    changes: { created: [row], updated: [], deleted: [] },
  });
  expect((await pull('local_homework', 0, 'b')).json().changes.created).toEqual([]);
  expect(
    (
      await api.inject({
        method: 'GET',
        url: route('local_homework') + '/pull?schemaVersion=1',
        headers: headers('unverified'),
      })
    ).statusCode,
  ).toBe(403);
});

test('a foreign-tenant parent rolls back the entire batch and a mismatched snapshot is rejected', async () => {
  const cursor = (await pull('local_homework')).json().timestamp;
  const pending = homework('must-rollback');
  expect(
    (
      await push('local_homework', cursor, {
        created: [pending, homework('crossed', 'assigned', 'student-b')],
      })
    ).statusCode,
  ).toBe(409);
  expect((await pull('local_homework', cursor)).json()).toEqual({
    timestamp: cursor,
    changes: { created: [], updated: [], deleted: [] },
  });
  expect(
    (await push('local_homework', cursor, { created: [{ ...pending, student_id: 'student-b' }] }))
      .statusCode,
  ).toBe(400);
});

test('stale changes and backward statuses are rejected; deleted IDs cannot be resurrected', async () => {
  const cursor = (await pull('local_homework')).json().timestamp;
  const initial = homework('status');
  expect((await push('local_homework', cursor, { created: [initial] })).statusCode).toBe(204);
  const updateCursor = (await pull('local_homework')).json().timestamp;
  expect(
    (await push('local_homework', cursor, { updated: [homework('status', 'submitted')] }))
      .statusCode,
  ).toBe(409);
  expect(
    (await push('local_homework', updateCursor, { updated: [homework('status', 'reviewed')] }))
      .statusCode,
  ).toBe(204);
  const deleteCursor = (await pull('local_homework')).json().timestamp;
  expect((await push('local_homework', deleteCursor, { updated: [initial] })).statusCode).toBe(409);
  expect((await push('local_homework', deleteCursor, { deleted: [initial.id] })).statusCode).toBe(
    204,
  );
  const deleted = (await pull('local_homework', deleteCursor)).json();
  expect(deleted.changes.deleted).toEqual([initial.id]);
  expect((await push('local_homework', deleted.timestamp, { created: [initial] })).statusCode).toBe(
    409,
  );
});

test('collections are bounded and exams cannot send arbitrary or excessive marks', async () => {
  const base = {
    studentId: id,
    subject: 'Physics',
    title: 'Fixture exam',
    heldOn: '2026-12-09',
    maxHundredths: 1000,
  };
  const row = { id: 'exam-1', student_id: id, snapshot: JSON.stringify({ ...base, result: null }) };
  const cursor = (await pull('local_exams')).json().timestamp;
  expect((await push('local_exams', cursor, { created: [row] })).statusCode).toBe(204);
  const after = (await pull('local_exams')).json().timestamp;
  expect(
    (
      await push('local_exams', after, {
        updated: [
          {
            ...row,
            snapshot: JSON.stringify({ ...base, result: { earnedHundredths: 1001, grade: '' } }),
          },
        ],
      })
    ).statusCode,
  ).toBe(400);
  expect((await pull('local_syllabus')).json().changes.created).toEqual([]);
  const previous = await api.inject({
    method: 'GET',
    url: '/api/v1/sync/pull?schemaVersion=2',
    headers: headers(),
  });
  expect(Object.keys(previous.json().changes)).toEqual([
    'students',
    'guardians',
    'student_guardians',
  ]);
});

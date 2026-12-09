import { expect, test } from 'vitest';
import { academicPushBytes, parseAcademicPush, splitAcademicBacklog } from './academic-sync.ts';

const scope = 'local_homework';
const row = (index: number, instructions = '') => ({
  id: 'homework-' + index,
  student_id: 'student-1',
  snapshot: JSON.stringify({
    studentId: 'student-1',
    title: 'Fixture',
    instructions,
    dueOn: null,
    status: 'assigned',
    addedAt: 1,
  }),
});
const created = (records: ReturnType<typeof row>[]) => ({
  lastPulledAt: 7,
  changes: { created: records, updated: [], deleted: [] },
});

test('academic backlog obeys both record count and exact UTF-8 request bytes', () => {
  const limited = splitAcademicBacklog(
    scope,
    created(Array.from({ length: 251 }, (_, index) => row(index))),
  )!;
  expect(limited.map((batch) => batch.changes.created.length)).toEqual([250, 1]);
  const unicode = Array.from({ length: 35 }, (_, index) => row(index, 'বাংলা 📚'.repeat(282)));
  const bounded = splitAcademicBacklog(scope, created(unicode))!;
  expect(bounded.length).toBeGreaterThan(1);
  expect(bounded.flatMap((batch) => batch.changes.created)).toEqual(unicode);
  for (const batch of bounded) {
    expect(new TextEncoder().encode(JSON.stringify(batch)).length).toBeLessThanOrEqual(
      academicPushBytes,
    );
    expect(parseAcademicPush(scope, batch)).toEqual(batch);
  }
});

test('academic backlog validates the whole queue before the first request', () => {
  const records = Array.from({ length: 251 }, (_, index) => row(index));
  expect(splitAcademicBacklog(scope, created([...records, row(0)]))).toBeNull();
  expect(
    splitAcademicBacklog(scope, created([...records, { ...row(251), snapshot: 'invalid' }])),
  ).toBeNull();
  expect(parseAcademicPush(scope, created(records))).toBeNull();
});

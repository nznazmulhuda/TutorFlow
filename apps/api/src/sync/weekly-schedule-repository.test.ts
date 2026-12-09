import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { createWeeklyScheduleSyncRepository } from './weekly-schedule-repository.ts';
import type { WeeklySchedule, WeeklyScheduleWire } from '@tutorflow/validation';

const pg = new PGlite();
const db = drizzle(pg);
const repo = createWeeklyScheduleSyncRepository({
  transaction: (run) => db.transaction((tx) => run((query) => tx.execute(query))),
});

beforeAll(async () => {
  await migrate(db, {
    migrationsFolder: fileURLToPath(new URL('../../drizzle/', import.meta.url)),
  });
  await pg.exec(`
    INSERT INTO users (id, display_name) VALUES ('a','A'),('b','B');
    INSERT INTO students (tutor_id,id,full_name) VALUES ('a','student-a','A'),('b','student-b','B');
  `);
}, 30_000);
afterAll(() => pg.close());

const create = (
  id: string,
  overrides: Partial<Omit<WeeklySchedule, 'studentId'>> = {},
  student = 'student-a',
): WeeklyScheduleWire => ({
  id,
  student_id: student,
  timezone: 'Asia/Dhaka',
  rule: JSON.stringify({
    title: 'Fixture',
    weekdays: [6],
    startTime: '23:30',
    durationMinutes: 30,
    travelBufferMinutes: 15,
    startsOn: '2026-12-12',
    endsOn: null,
    ...overrides,
  }),
});
const changes = (
  cursor: number,
  created: WeeklyScheduleWire[] = [],
  updated: WeeklyScheduleWire[] = [],
  deleted: string[] = [],
) => ({ lastPulledAt: cursor, changes: { weekly_schedules: { created, updated, deleted } } });

test('retry does not advance cursor; pull returns once and tenant scope hides rules', async () => {
  const before = await repo.pull('a', 0);
  const fixture = create('weekly-main');
  const payload = changes(before.timestamp, [fixture]);
  await repo.push('a', payload);
  await repo.push('a', payload);
  const result = await repo.pull('a', before.timestamp);
  expect(result.timestamp).toBe(before.timestamp + 1);
  expect(result.changes.weekly_schedules.created).toEqual([fixture]);
  expect((await repo.pull('a', result.timestamp)).changes.weekly_schedules.created).toEqual([]);
  expect((await repo.pull('b', 0)).changes.weekly_schedules.created).toEqual([]);
});

test('weekly rules account for overnight travel, date windows and exact boundaries', async () => {
  const before = await repo.pull('a', 0);
  const saturday = create('overnight-past', { endsOn: '2026-12-12' });
  const sunday = { weekdays: [0], startTime: '00:05', startsOn: '2026-12-13' };
  await expect(
    repo.push('a', changes(before.timestamp, [create('overnight', sunday)])),
  ).rejects.toThrow('SCHEDULE_OVERLAP');
  await expect(repo.push('a', changes(before.timestamp, [saturday]))).rejects.toThrow(
    'SCHEDULE_OVERLAP',
  );
  await repo.push(
    'a',
    changes(
      before.timestamp,
      [
        create('boundary', { ...sunday, startTime: '00:15' }),
        create('past window', { ...sunday, startsOn: '2026-12-06', endsOn: '2026-12-06' }),
      ].map((item) => ({ ...item, id: item.id.replace(' ', '-') })),
    ),
  );
});

test('concurrent overlapping proposals: only one commits; immutable parents cannot be rewritten', async () => {
  const { timestamp } = await repo.pull('a', 0);
  const monday = { weekdays: [1], startTime: '12:00' };
  const results = await Promise.allSettled([
    repo.push('a', changes(timestamp, [create('concurrent-a', monday)])),
    repo.push('a', changes(timestamp, [create('concurrent-b', monday)])),
  ]);
  expect(results.map((r) => r.status).sort()).toEqual(['fulfilled', 'rejected']);
  const current = await repo.pull('a', timestamp);
  expect(current.changes.weekly_schedules.created).toHaveLength(1);
  await expect(
    repo.push('a', changes(current.timestamp, [], [create('weekly-main', { title: 'Rewrite' })])),
  ).rejects.toThrow('SCHEDULE_RULE_IMMUTABLE');
  await expect(repo.push('a', changes(current.timestamp, [], [], ['weekly-main']))).rejects.toThrow(
    'SCHEDULE_DELETE_NOT_ALLOWED',
  );
});

test('cross-tenant foreign key atomically rejects a whole batch; unsupported child changes fail closed', async () => {
  const { timestamp } = await repo.pull('a', 0);
  const payload = changes(timestamp, [
    create('will-roll-back', { weekdays: [2] }),
    create('wrong-tutor', { weekdays: [3] }, 'student-b'),
  ]);
  await expect(repo.push('a', payload)).rejects.toMatchObject({ cause: { code: '23503' } });
  expect(await repo.pull('a', timestamp)).toMatchObject({
    timestamp,
    changes: {
      weekly_schedules: { created: [] },
    },
  });
  await expect(
    repo.push('a', {
      ...payload,
      changes: {
        ...payload.changes,
        class_attendance: { created: [{ id: 'not-supported' }], updated: [], deleted: [] },
      },
    }),
  ).rejects.toThrow('SYNC_INPUT_INVALID');
});

import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { createWeeklyScheduleSyncRepository } from './weekly-schedule-repository.ts';
import {
  parseWeeklyScheduleRow,
  replacementOccurrence,
  weeklyOccurrences,
  type WeeklySchedule,
  type WeeklyScheduleWire,
} from '@tutorflow/validation';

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

test('cross-tenant foreign key atomically rejects a whole batch; malformed child changes fail closed', async () => {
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

function occurrenceFixtures() {
  const zone = 'Asia/Dhaka';
  const parent = create('history', { weekdays: [4], startTime: '15:00', startsOn: '2025-01-02' });
  const rule = parseWeeklyScheduleRow(parent)!.rule;
  const original = weeklyOccurrences(rule, '2025-01-02', '2025-01-02', zone).occurrences[0]!;
  const replacement = replacementOccurrence(
    { localDate: '2025-01-03', startTime: '10:00' },
    rule,
    zone,
  )!;
  const key = parent.id + ':' + original.localDate;
  const move = {
    id: 'replaced-history',
    occurrence_key: key,
    details: JSON.stringify({
      scheduleId: parent.id,
      original,
      replacement,
      startTime: '10:00',
      kind: 'makeup',
    }),
  };
  const snapshot = {
    scheduleId: parent.id,
    studentId: parent.student_id,
    studentName: 'Fixture',
    title: rule.title,
    timezone: zone,
    localDate: replacement.localDate,
    originalLocalDate: original.localDate,
    startsAt: replacement.startsAt,
    endsAt: replacement.endsAt,
    recordedAt: replacement.endsAt,
    outcome: { status: 'absent', notes: 'Fixture student absent' },
  };
  const attendance = {
    id: 'history-result',
    occurrence_key: key,
    starts_at: replacement.startsAt,
    snapshot: JSON.stringify(snapshot),
  };
  return { parent, move, attendance, snapshot, original, replacement };
}

test('schedule, move and final attendance use one revision; retries and tenant pulls stay isolated', async () => {
  const { parent, move, attendance, snapshot, original } = occurrenceFixtures();
  const { timestamp } = await repo.pull('a', 0);
  const payload = {
    lastPulledAt: timestamp,
    changes: {
      weekly_schedules: changes(timestamp, [parent]).changes.weekly_schedules,
      class_replacements: { created: [move], updated: [], deleted: [] },
      class_attendance: { created: [attendance], updated: [], deleted: [] },
    },
  };
  const wrong = {
    ...attendance,
    starts_at: original.startsAt,
    snapshot: JSON.stringify({ ...snapshot, startsAt: original.startsAt }),
  };
  await expect(
    repo.push('a', {
      ...payload,
      changes: {
        ...payload.changes,
        class_attendance: { created: [wrong], updated: [], deleted: [] },
      },
    }),
  ).rejects.toThrow('ATTENDANCE_SLOT_INVALID');
  expect((await repo.pull('a', timestamp)).changes.weekly_schedules.created).toEqual([]);
  await repo.push('a', payload);
  await repo.push('a', payload);
  const result = await repo.pull('a', timestamp);
  expect(result.timestamp).toBe(timestamp + 1);
  expect(result.changes.weekly_schedules.created).toEqual([parent]);
  expect(result.changes.class_replacements.created).toEqual([move]);
  expect(result.changes.class_attendance.created).toEqual([attendance]);
  expect((await repo.pull('b', 0)).changes.class_attendance.created).toEqual([]);
  await expect(
    repo.push('b', {
      ...payload,
      lastPulledAt: (await repo.pull('b', 0)).timestamp,
      changes: {
        ...payload.changes,
        weekly_schedules: changes(1).changes.weekly_schedules,
      },
    }),
  ).rejects.toThrow('SCHEDULE_PARENT_NOT_FOUND');
  await expect(
    repo.push('a', {
      ...payload,
      lastPulledAt: result.timestamp,
      changes: {
        ...payload.changes,
        class_attendance: {
          created: [{ ...attendance, id: 'duplicate-other-device' }],
          updated: [],
          deleted: [],
        },
      },
    }),
  ).rejects.toThrow('ATTENDANCE_ALREADY_FINALIZED');
});

test('a weekly rule cannot later occupy an active makeup slot, even from a second device', async () => {
  const { timestamp } = await repo.pull('a', 0);
  const overlap = create('makeup-collision', {
    weekdays: [5],
    startTime: '10:20',
    startsOn: '2025-01-03',
    endsOn: '2025-01-03',
  });
  await expect(repo.push('a', changes(timestamp, [overlap]))).rejects.toThrow(
    'REPLACEMENT_OVERLAP',
  );
  expect((await repo.pull('a', timestamp)).timestamp).toBe(timestamp);
});

test('finalizing the original occurrence prevents a later device from moving it', async () => {
  const { parent, move, attendance, snapshot, original } = occurrenceFixtures();
  const first = (await repo.pull('a', 0)).timestamp;
  const date = '2025-01-09';
  const slot = weeklyOccurrences(parseWeeklyScheduleRow(parent)!.rule, date, date, 'Asia/Dhaka')
    .occurrences[0]!;
  const occurrence_key = parent.id + ':' + date;
  const fields = { ...snapshot, originalLocalDate: undefined };
  const result = {
    ...attendance,
    id: 'original-finalized',
    occurrence_key,
    starts_at: slot.startsAt,
    snapshot: JSON.stringify({
      ...fields,
      localDate: date,
      startsAt: slot.startsAt,
      endsAt: slot.endsAt,
      recordedAt: slot.endsAt,
    }),
  };
  const weekly_schedules = changes(first).changes.weekly_schedules;
  await repo.push('a', {
    lastPulledAt: first,
    changes: {
      weekly_schedules,
      class_attendance: { created: [result], updated: [], deleted: [] },
    },
  });
  const attempted = {
    ...move,
    id: 'late-move',
    occurrence_key,
    details: move.details.replace(JSON.stringify(original), JSON.stringify(slot)),
  };
  await expect(
    repo.push('a', {
      lastPulledAt: first,
      changes: {
        weekly_schedules,
        class_replacements: { created: [attempted], updated: [], deleted: [] },
      },
    }),
  ).rejects.toThrow('REPLACEMENT_ALREADY_FINALIZED');
});

test('a >250 scheduling backlog shares one checkpoint without splitting the class aggregate', async () => {
  const { timestamp } = await repo.pull('a', 0);
  const rows = Array.from({ length: 251 }, (_, index) => {
    const date = new Date(Date.UTC(2027, 0, 4 + index * 7)).toISOString().slice(0, 10);
    return create('backlog-' + index, {
      weekdays: [1],
      startTime: '14:00',
      startsOn: date,
      endsOn: date,
    });
  });
  await repo.push('a', changes(timestamp, rows));
  const result = await repo.pull('a', timestamp);
  expect(result.timestamp).toBe(timestamp + 1);
  expect(result.changes.weekly_schedules.created).toHaveLength(rows.length);
});

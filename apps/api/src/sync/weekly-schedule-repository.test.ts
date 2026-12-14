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

test('overlapping classes from two devices are both kept; immutable parents cannot be rewritten', async () => {
  const { timestamp } = await repo.pull('a', 0);
  const monday = { weekdays: [1], startTime: '12:00' };
  await Promise.all([
    repo.push('a', changes(timestamp, [create('concurrent-a', monday)])),
    repo.push('a', changes(timestamp, [create('concurrent-b', monday)])),
  ]);
  const current = await repo.pull('a', timestamp);
  expect(current.changes.weekly_schedules.created).toHaveLength(2);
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

test('a class can use the slot of a moved class, and a stopped routine keeps its history', async () => {
  const first = (await repo.pull('a', 0)).timestamp;
  const base = {
    weekdays: [3],
    startTime: '06:00',
    startsOn: '2025-02-05',
    travelBufferMinutes: 0,
  };
  const stopped = create('stopped', { ...base, endsOn: '2025-02-05' });
  const rule = parseWeeklyScheduleRow(stopped)!.rule;
  const day = '2025-02-12';
  const slot = weeklyOccurrences({ ...rule, endsOn: null }, day, day, 'Asia/Dhaka').occurrences[0]!;
  const { attendance, snapshot } = occurrenceFixtures();
  const late = {
    ...attendance,
    id: 'after-stop',
    occurrence_key: 'stopped:' + day,
    starts_at: slot.startsAt,
    snapshot: JSON.stringify({
      ...snapshot,
      scheduleId: 'stopped',
      originalLocalDate: undefined,
      title: rule.title,
      localDate: day,
      startsAt: slot.startsAt,
      endsAt: slot.endsAt,
      recordedAt: slot.endsAt,
    }),
  };
  await repo.push('a', {
    lastPulledAt: first,
    changes: {
      weekly_schedules: changes(first, [
        stopped,
        create('makeup-slot', {
          weekdays: [5],
          startTime: '10:20',
          startsOn: '2025-01-03',
          endsOn: '2025-01-03',
        }),
      ]).changes.weekly_schedules,
      class_attendance: { created: [late], updated: [], deleted: [] },
    },
  });
  const saved = (await repo.pull('a', first)).changes;
  expect(saved.weekly_schedules.created).toHaveLength(2);
  expect(saved.class_attendance.created).toHaveLength(1);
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

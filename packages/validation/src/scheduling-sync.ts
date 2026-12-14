import { atomicPushRows, exceedsAtomicPushRows } from './atomic-sync-limits.ts';
import { z } from 'zod';
import {
  replacementInput,
  sharesBatch,
  weeklyScheduleInput,
  type WeeklySchedule,
} from './scheduling.ts';
import { classSnapshot } from './attendance.ts';
import { enrollmentDate } from './common.ts';
import { syncCursor, syncRecordId } from './sync.ts';

// This first server slice handles only fixed Dhaka rules, after its 2009 DST period.
const timezone = z.literal('Asia/Dhaka');
function withoutClientMetadata(value: unknown) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return value;
  const fields = { ...value };
  Reflect.deleteProperty(fields, '_status');
  Reflect.deleteProperty(fields, '_changed');
  return fields;
}
const rawRow = z.preprocess(
  withoutClientMetadata,
  z.strictObject({
    id: syncRecordId,
    student_id: syncRecordId,
    timezone,
    rule: z.string().max(4096),
  }),
);
export type WeeklyScheduleWire = z.output<typeof rawRow>;

export function parseWeeklyScheduleRow(value: unknown) {
  const raw = rawRow.safeParse(value);
  if (!raw.success) return null;
  try {
    const rule: unknown = JSON.parse(raw.data.rule);
    if (!rule || typeof rule !== 'object' || Array.isArray(rule) || 'studentId' in rule)
      return null;
    const parsed = weeklyScheduleInput.safeParse({ ...rule, studentId: raw.data.student_id });
    if (!parsed.success || parsed.data.startsOn < '2010-01-01') return null;
    const { studentId, ...canonical } = parsed.data;
    canonical.weekdays.sort((a, b) => a - b);
    return {
      wire: { ...raw.data, student_id: studentId, rule: JSON.stringify(canonical) },
      rule: parsed.data,
    };
  } catch {
    return null;
  }
}

export const schedulingChildren = ['class_replacements', 'class_attendance'] as const;
export type SchedulingChild = (typeof schedulingChildren)[number];
const key = z
  .string()
  .max(75)
  .regex(/^[A-Za-z0-9_-]{1,64}:[0-9]{4}-[0-9]{2}-[0-9]{2}$/);
const rawReplacement = z.preprocess(
  withoutClientMetadata,
  z.strictObject({
    id: syncRecordId,
    occurrence_key: key,
    details: z.string().max(2500),
  }),
);
const rawAttendance = z.preprocess(
  withoutClientMetadata,
  z.strictObject({
    id: syncRecordId,
    occurrence_key: key,
    starts_at: z.number().int(),
    snapshot: z.string().max(12000),
  }),
);
const occurrence = z.strictObject({
  localDate: enrollmentDate,
  startsAt: z.number().int(),
  endsAt: z.number().int(),
  busyUntil: z.number().int(),
});
const replacementDetails = z.strictObject({
  scheduleId: syncRecordId,
  original: occurrence,
  replacement: occurrence,
  startTime: replacementInput.shape.startTime,
  kind: z.enum(['makeup', 'rescheduled']),
});
export type ReplacementWire = z.output<typeof rawReplacement>;
export type AttendanceWire = z.output<typeof rawAttendance>;

export function parseReplacementRow(value: unknown) {
  const raw = rawReplacement.safeParse(value);
  if (!raw.success) return null;
  try {
    const details = replacementDetails.safeParse(JSON.parse(raw.data.details));
    if (
      !details.success ||
      raw.data.occurrence_key !== details.data.scheduleId + ':' + details.data.original.localDate
    )
      return null;
    return { wire: { ...raw.data, details: JSON.stringify(details.data) }, details: details.data };
  } catch {
    return null;
  }
}
export function parseAttendanceRow(value: unknown) {
  const raw = rawAttendance.safeParse(value);
  if (!raw.success) return null;
  try {
    const snapshot = classSnapshot.safeParse(JSON.parse(raw.data.snapshot));
    if (
      !snapshot.success ||
      raw.data.starts_at !== snapshot.data.startsAt ||
      raw.data.occurrence_key !==
        snapshot.data.scheduleId +
          ':' +
          (snapshot.data.originalLocalDate ?? snapshot.data.localDate)
    )
      return null;
    return {
      wire: { ...raw.data, snapshot: JSON.stringify(snapshot.data) },
      snapshot: snapshot.data,
    };
  } catch {
    return null;
  }
}

function changeSchema<T extends z.ZodType>(row: T) {
  return z.strictObject({
    created: z.array(row).max(atomicPushRows),
    updated: z.array(row).max(atomicPushRows),
    deleted: z.array(syncRecordId).max(atomicPushRows),
  });
}
const pushSchema = z.strictObject({
  lastPulledAt: syncCursor.min(1),
  changes: z.strictObject({
    weekly_schedules: changeSchema(rawRow),
    class_replacements: changeSchema(rawReplacement).optional(),
    class_attendance: changeSchema(rawAttendance).optional(),
  }),
});
type Changes<T> = { created: T[]; updated: T[]; deleted: string[] };
function normalize<T extends { id: string }>(
  changes: Changes<T> | undefined,
  parse: (row: unknown) => { wire: T } | null,
): Changes<T> | null {
  if (!changes) return { created: [], updated: [], deleted: [] };
  const ids = new Set(changes.deleted);
  if (ids.size !== changes.deleted.length) return null;
  const created: T[] = [];
  const updated: T[] = [];
  for (const [source, target] of [
    [changes.created, created],
    [changes.updated, updated],
  ] as const) {
    for (const row of source) {
      const valid = parse(row);
      if (!valid || ids.has(row.id)) return null;
      ids.add(row.id);
      target.push(valid.wire);
    }
  }
  return { created, updated, deleted: changes.deleted };
}

export function parseWeeklySchedulePush(value: unknown) {
  const parsed = pushSchema.safeParse(value);
  if (!parsed.success || exceedsAtomicPushRows(parsed.data.changes)) return null;
  const changes = normalize(parsed.data.changes.weekly_schedules, parseWeeklyScheduleRow);
  const replacements = normalize(parsed.data.changes.class_replacements, parseReplacementRow);
  const attendance = normalize(parsed.data.changes.class_attendance, parseAttendanceRow);
  if (!changes || !replacements || !attendance) return null;
  return { lastPulledAt: parsed.data.lastPulledAt, changes, replacements, attendance };
}

const calendarDay = (date: string) => Date.parse(date + 'T00:00:00Z') / 86_400_000;
const minutes = (clock: string) => Number(clock.slice(0, 2)) * 60 + Number(clock.slice(3));

/** Compare unbounded same-zone recurrences without choosing a finite look-ahead window. */
export function weeklyDhakaRulesOverlap(a: WeeklySchedule, b: WeeklySchedule) {
  if (sharesBatch(a, b)) return false;
  const fromA = calendarDay(a.startsOn);
  const fromB = calendarDay(b.startsOn);
  const throughA = a.endsOn ? calendarDay(a.endsOn) : Infinity;
  const throughB = b.endsOn ? calendarDay(b.endsOn) : Infinity;
  const startA = minutes(a.startTime);
  const endA = startA + a.durationMinutes + a.travelBufferMinutes;
  for (const shift of [-1, 0, 1]) {
    const startB = minutes(b.startTime) + shift * 1440;
    const endB = startB + b.durationMinutes + b.travelBufferMinutes;
    if (startA >= endB || startB >= endA) continue;
    const first = Math.max(fromA, fromB - shift);
    const last = Math.min(throughA, throughB - shift);
    if (first > last) continue;
    const weekday = (((first + 4) % 7) + 7) % 7; // 1970-01-01 was a Thursday.
    if (
      a.weekdays.some(
        (day) =>
          b.weekdays.includes((day + shift + 7) % 7) && first + ((day - weekday + 7) % 7) <= last,
      )
    )
      return true;
  }
  return false;
}

export const schedulingPullQuery = z.strictObject({
  schemaVersion: z.literal('3'),
  lastPulledAt: z
    .string()
    .max(16)
    .regex(/^[0-9]+$/)
    .transform(Number)
    .pipe(syncCursor)
    .optional(),
});

function createdOnly<T extends z.ZodType>(row: T) {
  return z.strictObject({ created: z.array(row), updated: z.tuple([]), deleted: z.tuple([]) });
}
const schedulingPull = z.strictObject({
  timestamp: syncCursor.min(1),
  changes: z.strictObject({
    weekly_schedules: createdOnly(rawRow),
    class_replacements: createdOnly(rawReplacement),
    class_attendance: createdOnly(rawAttendance),
  }),
});

export function parseSchedulingPullResult(value: unknown) {
  const parsed = schedulingPull.safeParse(value);
  if (!parsed.success) return null;
  const weekly_schedules = normalize(parsed.data.changes.weekly_schedules, parseWeeklyScheduleRow);
  const class_replacements = normalize(parsed.data.changes.class_replacements, parseReplacementRow);
  const class_attendance = normalize(parsed.data.changes.class_attendance, parseAttendanceRow);
  if (!weekly_schedules || !class_replacements || !class_attendance) return null;
  return {
    timestamp: parsed.data.timestamp,
    changes: { weekly_schedules, class_replacements, class_attendance },
  };
}

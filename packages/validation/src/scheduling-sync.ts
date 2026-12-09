import { z } from 'zod';
import { weeklyScheduleInput, type WeeklySchedule } from './scheduling.ts';
import { syncCursor, syncRecordId } from './sync.ts';

// This first server slice handles only fixed Dhaka rules, after its 2009 DST period.
const timezone = z.literal('Asia/Dhaka');
const rawRow = z.preprocess(
  (value) => {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return value;
    const fields = { ...value };
    Reflect.deleteProperty(fields, '_status');
    Reflect.deleteProperty(fields, '_changed');
    return fields;
  },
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

const changeSchema = z.strictObject({
  created: z.array(rawRow).max(250),
  updated: z.array(rawRow).max(250),
  deleted: z.array(syncRecordId).max(250),
});
const pushSchema = z.strictObject({
  lastPulledAt: syncCursor.min(1),
  changes: z.strictObject({
    weekly_schedules: changeSchema,
    class_replacements: z
      .strictObject({ created: z.tuple([]), updated: z.tuple([]), deleted: z.tuple([]) })
      .optional(),
    class_attendance: z
      .strictObject({ created: z.tuple([]), updated: z.tuple([]), deleted: z.tuple([]) })
      .optional(),
  }),
});

export function parseWeeklySchedulePush(value: unknown) {
  const parsed = pushSchema.safeParse(value);
  if (!parsed.success) return null;
  const changes = parsed.data.changes.weekly_schedules;
  const ids = new Set(changes.deleted);
  if (ids.size !== changes.deleted.length) return null;
  const created: WeeklyScheduleWire[] = [];
  const updated: WeeklyScheduleWire[] = [];
  for (const [source, target] of [
    [changes.created, created],
    [changes.updated, updated],
  ] as const) {
    for (const row of source) {
      const valid = parseWeeklyScheduleRow(row);
      if (!valid || ids.has(row.id)) return null;
      ids.add(row.id);
      target.push(valid.wire);
    }
  }
  return {
    lastPulledAt: parsed.data.lastPulledAt,
    changes: { created, updated, deleted: changes.deleted },
  };
}

const calendarDay = (date: string) => Date.parse(date + 'T00:00:00Z') / 86_400_000;
const minutes = (clock: string) => Number(clock.slice(0, 2)) * 60 + Number(clock.slice(3));

/** Compare unbounded same-zone recurrences without choosing a finite look-ahead window. */
export function weeklyDhakaRulesOverlap(a: WeeklySchedule, b: WeeklySchedule) {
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

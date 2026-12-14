import {
  canRecordAttendance,
  parseAttendanceRow,
  parseReplacementRow,
  replacementOccurrence,
  weeklyOccurrences,
  type ClassOccurrence,
  type WeeklySchedule,
} from '@tutorflow/validation';
import { SyncConflict } from './repository.ts';

type Replacement = NonNullable<ReturnType<typeof parseReplacementRow>>;
type Attendance = NonNullable<ReturnType<typeof parseAttendanceRow>>;
const zone = 'Asia/Dhaka';
const sameSlot = (a: ClassOccurrence, b: ClassOccurrence) =>
  a.localDate === b.localDate &&
  a.startsAt === b.startsAt &&
  a.endsAt === b.endsAt &&
  a.busyUntil === b.busyUntil;

function originalFor(rule: WeeklySchedule, day: string) {
  // A tuition stopped later keeps the classes that were already moved or recorded.
  const slot = weeklyOccurrences({ ...rule, endsOn: null }, day, day, zone).occurrences[0];
  if (!slot) throw new SyncConflict('SCHEDULE_OCCURRENCE_NOT_FOUND');
  return slot;
}

export function validateReplacement(rules: ReadonlyMap<string, WeeklySchedule>, item: Replacement) {
  const { details: d } = item;
  const rule = rules.get(d.scheduleId);
  if (!rule) throw new SyncConflict('SCHEDULE_PARENT_NOT_FOUND');
  const original = originalFor(rule, d.original.localDate);
  const replacement = replacementOccurrence(
    {
      localDate: d.replacement.localDate,
      startTime: d.startTime,
    },
    rule,
    zone,
  );
  if (
    d.replacement.localDate < '2010-01-01' ||
    !replacement ||
    !sameSlot(original, d.original) ||
    !sameSlot(replacement, d.replacement) ||
    replacement.startsAt === original.startsAt
  )
    throw new SyncConflict('REPLACEMENT_SLOT_INVALID');
}

export function validateAttendance(
  rules: ReadonlyMap<string, WeeklySchedule>,
  moves: ReadonlyMap<string, Replacement>,
  item: Attendance,
  now: number,
) {
  const { snapshot: s } = item;
  const rule = rules.get(s.scheduleId);
  if (!rule) throw new SyncConflict('SCHEDULE_PARENT_NOT_FOUND');
  const move = moves.get(item.wire.occurrence_key);
  const expected = move?.details.replacement ?? originalFor(rule, s.localDate);
  if (
    (move?.details.original.localDate ?? undefined) !== s.originalLocalDate ||
    s.studentId !== rule.studentId ||
    s.timezone !== zone ||
    s.title !== rule.title ||
    s.localDate !== expected.localDate ||
    s.startsAt !== expected.startsAt ||
    s.endsAt !== expected.endsAt
  )
    throw new SyncConflict('ATTENDANCE_SLOT_INVALID');
  if (
    s.recordedAt <= 0 ||
    s.recordedAt > now + 300_000 ||
    !canRecordAttendance(s.outcome, s.startsAt, Math.min(s.recordedAt, now))
  )
    throw new SyncConflict('ATTENDANCE_TIME_INVALID');
}

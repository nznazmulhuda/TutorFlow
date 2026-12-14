import { z } from 'zod';
import { enrollmentDate } from './common.ts';

const dayMs = 86_400_000;
const hourMs = 3_600_000;
const minuteMs = 60_000;
const localClock = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);

export const weeklyScheduleInput = z
  .strictObject({
    studentId: z.string().regex(/^[A-Za-z0-9_-]{1,64}$/),
    title: z.string().trim().min(1).max(120),
    weekdays: z.array(z.number().int().min(0).max(6)).min(1).max(7),
    startTime: localClock,
    durationMinutes: z.number().int().min(5).max(360),
    travelBufferMinutes: z.number().int().min(0).max(180).default(0),
    startsOn: enrollmentDate,
    endsOn: enrollmentDate.nullable().default(null),
    batchId: z
      .string()
      .regex(/^[A-Za-z0-9_-]{1,64}$/)
      .optional(),
    /** Which of the student's tuitions this routine belongs to. */
    enrollmentId: z
      .string()
      .regex(/^[A-Za-z0-9_-]{1,64}$/)
      .optional(),
    /** Whether a class the student misses still counts towards payment. */
    countAbsent: z.boolean().optional(),
  })
  .superRefine((schedule, context) => {
    if (new Set(schedule.weekdays).size !== schedule.weekdays.length) {
      context.addIssue({
        code: 'custom',
        path: ['weekdays'],
        message: 'Choose each weekday only once.',
      });
    }
    if (schedule.endsOn && schedule.endsOn < schedule.startsOn) {
      context.addIssue({
        code: 'custom',
        path: ['endsOn'],
        message: 'End date must be at or after start date.',
      });
    }
  });

export type WeeklySchedule = z.output<typeof weeklyScheduleInput>;
export type ClassOccurrence = {
  localDate: string;
  startsAt: number;
  endsAt: number;
  busyUntil: number;
};

function utcDay(date: string) {
  enrollmentDate.parse(date);
  return Date.parse(date + 'T00:00:00.000Z');
}

export function addCalendarDays(date: string, days: number) {
  if (!Number.isSafeInteger(days)) throw new RangeError('Days must be a whole number');
  return new Date(utcDay(date) + dayMs * days).toISOString().slice(0, 10);
}

export function createWallClock(timezone: string) {
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone: timezone,
    calendar: 'gregory',
    numberingSystem: 'latn',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  });
  function parts(instant: number) {
    const parts = Object.fromEntries(
      formatter.formatToParts(instant).map(({ type, value }) => [type, value]),
    );
    return {
      date: `${parts.year.padStart(4, '0')}-${parts.month}-${parts.day}`,
      time: `${parts.hour}:${parts.minute}`,
    };
  }
  return {
    dateAt(instant: number) {
      return parts(instant).date;
    },
    resolve(date: string, time: string) {
      localClock.parse(time);
      const wall =
        utcDay(date) + Number(time.slice(0, 2)) * hourMs + Number(time.slice(3)) * minuteMs;
      const possible = new Set<number>();
      for (const delta of [-36, -12, 0, 12, 36]) {
        const nearby = wall + delta * hourMs;
        const viewed = parts(nearby);
        const offset = Date.parse(viewed.date + 'T' + viewed.time + ':00Z') - nearby;
        const candidate = wall - offset;
        const rendered = parts(candidate);
        if (rendered.date === date && rendered.time === time) possible.add(candidate);
      }
      if (possible.size !== 1) return null; // A DST gap or repeated local time needs explicit user resolution.
      return possible.values().next().value ?? null;
    },
  };
}

export function weeklyOccurrences(
  schedule: WeeklySchedule,
  from: string,
  through: string,
  timezone: string,
) {
  const rangeStart = utcDay(from);
  const rangeEnd = utcDay(through);
  if (rangeEnd < rangeStart || rangeEnd - rangeStart > 366 * dayMs) {
    throw new RangeError('Schedule window must be no more than one year.');
  }
  const clock = createWallClock(timezone);
  const occurrences: ClassOccurrence[] = [];
  const ambiguousDates: string[] = [];
  for (let day = Math.max(rangeStart, utcDay(schedule.startsOn)); day <= rangeEnd; day += dayMs) {
    const plainDate = new Date(day);
    const localDate = plainDate.toISOString().slice(0, 10);
    if (schedule.endsOn && localDate > schedule.endsOn) break;
    if (!schedule.weekdays.includes(plainDate.getUTCDay())) continue;
    const startsAt = clock.resolve(localDate, schedule.startTime);
    if (startsAt === null) {
      ambiguousDates.push(localDate);
      continue;
    }
    const endsAt = startsAt + schedule.durationMinutes * minuteMs;
    occurrences.push({
      localDate,
      startsAt,
      endsAt,
      busyUntil: endsAt + schedule.travelBufferMinutes * minuteMs,
    });
  }
  return { occurrences, ambiguousDates };
}

/** Students of one batch sit in the same class, so their rules never block each other. */
export function sharesBatch(a: { batchId?: string }, b: { batchId?: string }) {
  return !!a.batchId && a.batchId === b.batchId;
}

export function occurrencesConflict(a: ClassOccurrence, b: ClassOccurrence) {
  return a.startsAt < b.busyUntil && b.startsAt < a.busyUntil;
}

export const replacementInput = z.strictObject({
  localDate: enrollmentDate,
  startTime: localClock,
});

export type ReplacementInput = z.input<typeof replacementInput>;

export function replacementOccurrence(
  value: ReplacementInput,
  schedule: WeeklySchedule,
  timezone: string,
): ClassOccurrence | null {
  const input = replacementInput.parse(value);
  const startsAt = createWallClock(timezone).resolve(input.localDate, input.startTime);
  if (startsAt === null) return null;
  const endsAt = startsAt + schedule.durationMinutes * minuteMs;
  return {
    localDate: input.localDate,
    startsAt,
    endsAt,
    busyUntil: endsAt + schedule.travelBufferMinutes * minuteMs,
  };
}

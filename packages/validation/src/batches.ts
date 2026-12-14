import { z } from 'zod';
import { billingPlan } from './billing.ts';
import { enrollmentDate, minorUnits } from './common.ts';
import { weeklyScheduleInput } from './scheduling.ts';

const amount = minorUnits.refine((value) => value > 0);
const monthly = z.strictObject({
  kind: z.enum(['calendar-month', 'joining-month']),
  amountMinor: amount,
});
const perClasses = z.strictObject({
  kind: z.literal('class-based'),
  amountMinor: amount,
  classesPerCycle: z.number().int().min(1).max(366),
});

const fixedTiming = z.strictObject({
  type: z.literal('fixed'),
  weekdays: z
    .array(z.number().int().min(0).max(6))
    .min(1)
    .max(7)
    .refine((days) => new Set(days).size === days.length, 'Choose each weekday only once.'),
  startTime: weeklyScheduleInput.shape.startTime,
  durationMinutes: z.number().int().min(5).max(360),
});

/** How a student pays and when they study. A batch holds one set for all its students. */
export const teachingTerms = z.strictObject({
  payment: z.discriminatedUnion('kind', [monthly, perClasses]),
  timing: z.discriminatedUnion('type', [
    fixedTiming,
    z.strictObject({ type: z.literal('flexible') }),
  ]),
  /** Classes promised in a month, when the teacher agreed a number. */
  classesPerMonth: z.number().int().min(1).max(62).optional(),
  /** Whether a class the student misses counts, unless changed for that class. */
  countAbsent: z.boolean().default(true),
});
export type TeachingTerms = z.output<typeof teachingTerms>;

export const batchInput = z
  .strictObject({
    name: z.string().trim().min(1).max(80),
    startsOn: enrollmentDate,
    endsOn: enrollmentDate.nullable(),
    terms: teachingTerms,
  })
  .refine((batch) => !batch.endsOn || batch.endsOn >= batch.startsOn, {
    path: ['endsOn'],
    message: 'End date must be at or after start date.',
  });
export type BatchInput = z.output<typeof batchInput>;

export function planFromTerms(
  terms: TeachingTerms,
  versionId: string,
  startsOn: string,
  endsOn: string | null,
  extra: { enrollmentId?: string; discountMinor?: number } = {},
) {
  const discount = extra.discountMinor ?? 0;
  if (discount >= terms.payment.amountMinor)
    throw new RangeError('The discount must be less than the fee.');
  return billingPlan.parse({
    ...terms.payment,
    amountMinor: terms.payment.amountMinor - discount,
    versionId,
    startsOn,
    ...(endsOn ? { endsOn } : {}),
    ...(extra.enrollmentId ? { enrollmentId: extra.enrollmentId } : {}),
    ...(discount ? { discountMinor: discount } : {}),
  });
}

/** The weekly class a student gets from these terms, or null when the time is flexible. */
export function scheduleFromTerms(
  terms: TeachingTerms,
  shape: {
    studentId: string;
    title: string;
    startsOn: string;
    endsOn: string | null;
    batchId?: string;
    enrollmentId?: string;
  },
) {
  if (terms.timing.type === 'flexible') return null;
  const { weekdays, startTime, durationMinutes } = terms.timing;
  return weeklyScheduleInput.parse({
    ...shape,
    weekdays,
    startTime,
    durationMinutes,
    countAbsent: terms.countAbsent,
  });
}

/**
 * Classes counted this month against the promised number, and what earlier months still owe.
 * The month of joining is pro-rata free: it never adds to the owed classes.
 */
export function classProgress(
  perMonth: number,
  joinedOn: string,
  today: string,
  countedOn: readonly string[],
) {
  const month = today.slice(0, 7);
  const first = joinedOn.slice(0, 7);
  const [year, number] = first.split('-').map(Number) as [number, number];
  const [thisYear, thisNumber] = month.split('-').map(Number) as [number, number];
  const fullMonths = Math.max(
    0,
    (thisYear - year) * 12 + thisNumber - number - (joinedOn.endsWith('-01') ? 0 : 1),
  );
  const fullFrom = joinedOn.endsWith('-01')
    ? first
    : new Date(Date.UTC(year, number, 1)).toISOString().slice(0, 7);
  const earlier = countedOn.filter(
    (on) => on.slice(0, 7) >= fullFrom && on.slice(0, 7) < month,
  ).length;
  return {
    thisMonth: countedOn.filter((on) => on.slice(0, 7) === month).length,
    target: perMonth,
    owed: Math.max(0, fullMonths * perMonth - earlier),
  };
}

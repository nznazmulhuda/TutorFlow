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
) {
  return billingPlan.parse({
    ...terms.payment,
    versionId,
    startsOn,
    ...(endsOn ? { endsOn } : {}),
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
  },
) {
  if (terms.timing.type === 'flexible') return null;
  const { weekdays, startTime, durationMinutes } = terms.timing;
  return weeklyScheduleInput.parse({ ...shape, weekdays, startTime, durationMinutes });
}

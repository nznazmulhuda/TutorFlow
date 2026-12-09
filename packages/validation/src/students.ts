import { z } from 'zod';
import { enrollmentDate, minorUnits } from './common.ts';

export const studentStatuses = ['active', 'paused', 'archived', 'discontinued'] as const;

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((value) => value || null)
    .nullish();

const personName = z.string().trim().min(1).max(120);
const phone = z
  .string()
  .trim()
  .max(32)
  .refine(
    (value) =>
      !value || (/^\+?[0-9() .-]+$/.test(value) && (value.match(/[0-9]/g)?.length ?? 0) >= 5),
    'Enter a phone number with digits, spaces, or common phone punctuation',
  )
  .transform((value) => value || null)
  .nullish();

export const studentCreate = z.strictObject({
  fullName: personName,
  phone,
  institution: optionalText(160),
  grade: optionalText(48),
  address: optionalText(512),
  enrollmentDate: enrollmentDate.nullish(),
  monthlyFeeMinor: minorUnits.nullish(),
  notes: optionalText(4000),
});

export const guardianCreate = z.strictObject({
  fullName: personName,
  phone,
  relationship: optionalText(80),
});

export type StudentCreate = z.input<typeof studentCreate>;
export type GuardianCreate = z.input<typeof guardianCreate>;

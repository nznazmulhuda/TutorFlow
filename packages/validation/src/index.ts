import { z } from 'zod';

export const enrollmentDate = z.iso.date();

export const minorUnits = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER);

export const tutorTimezone = z
  .string()
  .trim()
  .min(1)
  .max(64)
  .refine((zone) => {
    try {
      new Intl.DateTimeFormat('en', { timeZone: zone });
      return true;
    } catch {
      return false;
    }
  }, 'Choose a valid IANA time zone');

export const tutorSettingsInput = z.strictObject({
  timezone: tutorTimezone.default('Asia/Dhaka'),
  currency: z.literal('BDT').default('BDT'),
});

export type TutorSettingsInput = z.input<typeof tutorSettingsInput>;
export type TutorSettings = z.output<typeof tutorSettingsInput>;

export const tutorProfileInput = z.strictObject({
  displayName: z.string().trim().min(2).max(120),
  ...tutorSettingsInput.shape,
});

export type TutorProfile = z.output<typeof tutorProfileInput>;

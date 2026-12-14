import { z } from 'zod';

export { enrollmentDate, minorUnits } from './common.ts';
export { guardianCreate, studentCreate, studentStatuses } from './students.ts';
export type { GuardianCreate, StudentCreate } from './students.ts';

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

export {
  syncCollections,
  syncCursor,
  syncMigration,
  syncPullOutput,
  syncPullQuery,
  syncPushInput,
} from './sync.ts';
export type { GuardianLinkWire, GuardianWire, StudentWire, SyncPush } from './sync.ts';

export {
  addCalendarDays,
  createWallClock,
  occurrencesConflict,
  replacementInput,
  replacementOccurrence,
  sharesBatch,
  weeklyOccurrences,
  weeklyScheduleInput,
} from './scheduling.ts';
export type { ClassOccurrence, ReplacementInput, WeeklySchedule } from './scheduling.ts';
export * from './attendance.ts';
export * from './batches.ts';
export * from './billing.ts';
export * from './payment-ledger.ts';
export * from './billing-export.ts';
export * from './expenses.ts';
export * from './dashboard.ts';
export * from './phone.ts';
export * from './homework.ts';
export * from './syllabus.ts';
export * from './exams.ts';
export * from './student-progress.ts';
export * from './financial-report.ts';
export * from './reminders.ts';
export * from './academic-sync.ts';
export * from './scheduling-sync.ts';
export * from './billing-sync.ts';
export * from './atomic-sync-limits.ts';
export * from './workspace-sync.ts';

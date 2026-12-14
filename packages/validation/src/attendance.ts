import { z } from 'zod';
import { enrollmentDate } from './common.ts';

export const attendanceOutcomes = ['completed', 'absent', 'cancelled'] as const;
const shortText = z.string().trim().max(500).default('');
export const attendanceInput = z.discriminatedUnion('status', [
  z.strictObject({
    status: z.literal('completed'),
    actualDurationMinutes: z.number().int().min(1).max(720),
    topic: shortText,
    notes: z.string().trim().max(2000).default(''),
    homework: shortText,
  }),
  z.strictObject({
    status: z.enum(['absent', 'cancelled']),
    /** The teacher counts this class for payment although it was not taught. */
    counted: z.boolean().optional(),
    notes: z.string().trim().max(2000).default(''),
  }),
]);
export type AttendanceInput = z.input<typeof attendanceInput>;
export type Attendance = z.output<typeof attendanceInput>;

export const classSnapshot = z.strictObject({
  scheduleId: z.string().min(1).max(64),
  studentId: z.string().min(1).max(64),
  studentName: z.string().min(1).max(250),
  title: z.string().min(1).max(120),
  timezone: z.string().min(1).max(100),
  localDate: enrollmentDate,
  originalLocalDate: enrollmentDate.optional(),
  startsAt: z.number().int(),
  endsAt: z.number().int(),
  recordedAt: z.number().int(),
  outcome: attendanceInput,
});
export type ClassSnapshot = z.output<typeof classSnapshot>;

/** Taught classes always count; missed or cancelled ones only when the teacher says so. */
export function countsAsClass(outcome: Attendance) {
  return outcome.status === 'completed' || !!outcome.counted;
}

export function canRecordAttendance(outcome: Attendance, startsAt: number, now: number) {
  return outcome.status === 'cancelled' || now >= startsAt;
}

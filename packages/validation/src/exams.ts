import { z } from 'zod';

const mark = z.number().int().min(0).max(100_000);

export const examInput = z.object({
  studentId: z.string().min(1).max(128),
  subject: z.string().trim().min(1).max(100),
  title: z.string().trim().min(1).max(160),
  heldOn: z.iso.date(),
  maxHundredths: mark.min(1),
});
export const examResult = z.object({
  earnedHundredths: mark,
  grade: z.string().trim().max(20),
});
export const examSnapshot = examInput
  .extend({
    result: examResult.nullable(),
  })
  .refine((exam) => !exam.result || exam.result.earnedHundredths <= exam.maxHundredths, {
    message: 'Marks earned cannot exceed the total.',
  });
export type ExamInput = z.input<typeof examInput>;
export type ExamResult = z.input<typeof examResult>;
export type Exam = z.output<typeof examSnapshot>;

// Store whole hundredths so boundary checks do not rely on floating point arithmetic.
export function parseExamMarks(value: string): number | null {
  const input = value.trim();
  if (!/^\d{1,4}(?:\.\d{1,2})?$/.test(input)) return null;
  const [whole, fraction = ''] = input.split('.');
  const hundredths = Number(whole) * 100 + Number(fraction.padEnd(2, '0'));
  return mark.safeParse(hundredths).success ? hundredths : null;
}

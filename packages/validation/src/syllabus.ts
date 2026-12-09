import { z } from 'zod';

export const syllabusStatus = z.enum(['planned', 'in_progress', 'completed']);
export const syllabusInput = z.object({
  studentId: z.string().min(1).max(128),
  subject: z.string().trim().min(1).max(100),
  topic: z.string().trim().min(1).max(160),
});
export const syllabusSnapshot = syllabusInput.extend({
  status: syllabusStatus,
  addedAt: z.number().int().nonnegative(),
});
export type SyllabusInput = z.input<typeof syllabusInput>;
export type SyllabusStatus = z.infer<typeof syllabusStatus>;
export type SyllabusItem = z.infer<typeof syllabusSnapshot>;

export function syllabusProgress(items: readonly Pick<SyllabusItem, 'status'>[]) {
  const total = items.length;
  const completed = items.filter((item) => item.status === 'completed').length;
  const inProgress = items.filter((item) => item.status === 'in_progress').length;
  return { total, completed, inProgress, planned: total - completed - inProgress };
}

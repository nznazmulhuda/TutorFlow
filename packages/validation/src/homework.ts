import { z } from 'zod';

export const homeworkInput = z.object({
  studentId: z.string().min(1).max(128),
  title: z.string().trim().min(1).max(160),
  instructions: z.string().trim().max(4000),
  dueOn: z.iso.date().nullable(),
});
export const homeworkStatus = z.enum(['assigned', 'submitted', 'reviewed']);
export const homeworkSnapshot = homeworkInput.extend({
  status: homeworkStatus,
  addedAt: z.number().int().nonnegative(),
});
export type HomeworkInput = z.input<typeof homeworkInput>;
export type HomeworkStatus = z.infer<typeof homeworkStatus>;
export type Homework = z.infer<typeof homeworkSnapshot>;

export function nextHomeworkStatus(status: HomeworkStatus): HomeworkStatus | undefined {
  if (status === 'assigned') return 'submitted';
  if (status === 'submitted') return 'reviewed';
  return undefined;
}

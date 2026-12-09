import { describe, expect, it } from 'vitest';
import { homeworkInput, homeworkSnapshot, nextHomeworkStatus } from './homework.ts';

describe('homework tracking', () => {
  const input = {
    studentId: 'synthetic',
    title: '  Quadratics  ',
    instructions: '  Chapter 2  ',
    dueOn: '2027-01-05',
  };

  it('normalizes fields and allows an optional due date', () => {
    expect(homeworkInput.parse({ ...input, dueOn: null })).toEqual({
      ...input,
      title: 'Quadratics',
      instructions: 'Chapter 2',
      dueOn: null,
    });
  });

  it('rejects invalid calendar dates, whitespace titles, and unknown statuses', () => {
    expect(homeworkInput.safeParse({ ...input, dueOn: '2027-02-29' }).success).toBe(false);
    expect(homeworkInput.safeParse({ ...input, title: ' ' }).success).toBe(false);
    expect(homeworkSnapshot.safeParse({ ...input, status: 'closed', addedAt: 1 }).success).toBe(
      false,
    );
  });

  it('progresses from assigned to submitted to reviewed only', () => {
    expect(nextHomeworkStatus('assigned')).toBe('submitted');
    expect(nextHomeworkStatus('submitted')).toBe('reviewed');
    expect(nextHomeworkStatus('reviewed')).toBeUndefined();
  });
});

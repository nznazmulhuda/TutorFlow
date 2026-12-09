import { describe, expect, it } from 'vitest';
import { syllabusInput, syllabusProgress, syllabusSnapshot } from './syllabus.ts';

describe('student syllabus', () => {
  const raw = { studentId: 'synthetic', subject: ' Physics ', topic: ' Motion ' };

  it('normalizes subject and topic and rejects missing fields', () => {
    expect(syllabusInput.parse(raw)).toEqual({
      studentId: 'synthetic',
      subject: 'Physics',
      topic: 'Motion',
    });
    expect(syllabusInput.safeParse({ ...raw, subject: ' ' }).success).toBe(false);
    expect(syllabusInput.safeParse({ ...raw, studentId: '' }).success).toBe(false);
  });

  it('accepts only supported status values on stored topics', () => {
    expect(syllabusSnapshot.safeParse({ ...raw, status: 'in_progress', addedAt: 0 }).success).toBe(
      true,
    );
    expect(syllabusSnapshot.safeParse({ ...raw, status: 'submitted', addedAt: 0 }).success).toBe(
      false,
    );
  });

  it('never counts in-progress or planned topics as completed', () => {
    expect(
      syllabusProgress([{ status: 'planned' }, { status: 'in_progress' }, { status: 'completed' }]),
    ).toEqual({ total: 3, planned: 1, inProgress: 1, completed: 1 });
    expect(syllabusProgress([])).toEqual({ total: 0, planned: 0, inProgress: 0, completed: 0 });
  });
});

import { expect, it } from 'vitest';
import { studentProgress } from './student-progress.ts';

const exam = {
  studentId: 'student-a',
  subject: 'ICT',
  title: 'Exam',
  heldOn: '2027-01-01',
  maxHundredths: 1000,
  result: null,
};
it('keeps zero marks in the weighted total and omits ungraded exams', () => {
  const exams = [
    exam,
    { ...exam, maxHundredths: 3000, result: { earnedHundredths: 2000, grade: '' } },
    { ...exam, result: { earnedHundredths: 0, grade: '' } },
  ];
  expect(studentProgress('student-a', { exams, homework: [], syllabus: [] }).exams).toMatchObject({
    weightedPercent: 50,
    total: 3,
    graded: 2,
    ungraded: 1,
  });
  expect(
    studentProgress('student-a', { exams: [exam], homework: [], syllabus: [] }).exams
      .weightedPercent,
  ).toBeNull();
});
it('keeps every section scoped to the selected student', () => {
  const result = studentProgress('student-a', {
    exams: [{ ...exam, studentId: 'student-b' }],
    homework: [
      {
        studentId: 'student-b',
        title: 'Homework',
        instructions: '',
        dueOn: null,
        status: 'submitted',
        addedAt: 1,
      },
    ],
    syllabus: [
      { studentId: 'student-b', subject: 'ICT', topic: 'Arrays', status: 'completed', addedAt: 1 },
    ],
  });
  expect([result.exams.total, result.homework.total, result.syllabus.total]).toEqual([0, 0, 0]);
});

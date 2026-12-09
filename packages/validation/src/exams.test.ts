import { expect, it } from 'vitest';
import { examSnapshot, parseExamMarks } from './exams.ts';

const exam = {
  studentId: 'sample',
  subject: 'Physics',
  title: 'Motion',
  heldOn: '2027-01-06',
  maxHundredths: 1000,
};
it('parses marks as exact hundredths and rejects unsupported input', () => {
  expect(['0', '7.05', '9.5', '10.00'].map(parseExamMarks)).toEqual([0, 705, 950, 1000]);
  expect(['', '-1', '1e2', '3.001', '1000.01'].map(parseExamMarks)).toEqual([
    null,
    null,
    null,
    null,
    null,
  ]);
});
it('rejects invalid exam dates or a zero maximum', () => {
  expect(examSnapshot.safeParse({ ...exam, result: null, heldOn: '2027-02-29' }).success).toBe(
    false,
  );
  expect(examSnapshot.safeParse({ ...exam, result: null, maxHundredths: 0 }).success).toBe(false);
});
it('distinguishes no result from zero marks and enforces the exam maximum', () => {
  for (const result of [
    null,
    { earnedHundredths: 0, grade: '' },
    { earnedHundredths: 1000, grade: 'A+' },
  ]) {
    expect(examSnapshot.safeParse({ ...exam, result }).success).toBe(true);
  }
  expect(
    examSnapshot.safeParse({ ...exam, result: { earnedHundredths: 1001, grade: '' } }).success,
  ).toBe(false);
});

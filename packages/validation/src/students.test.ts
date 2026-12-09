import { expect, test } from 'vitest';
import { guardianCreate, studentCreate } from './students.ts';

test('accepts minimal students and trims optional records without losing local names or leading zeros', () => {
  expect(studentCreate.parse({ fullName: ' নীলা ', phone: ' 01700 000000 ', grade: ' ' })).toEqual({
    fullName: 'নীলা',
    phone: '01700 000000',
    grade: null,
  });
  expect(guardianCreate.parse({ fullName: 'Example Guardian' })).toEqual({
    fullName: 'Example Guardian',
  });
});

test('rejects tenant ownership, status injection, invalid dates, and fractional money', () => {
  for (const invalid of [
    { tutorId: 'another-tutor' },
    { status: 'archived' },
    { enrollmentDate: '2026-02-29' },
    { monthlyFeeMinor: 1.1 },
    { phone: 'example' },
  ]) {
    expect(studentCreate.safeParse({ fullName: 'Student', ...invalid }).success).toBe(false);
  }
});

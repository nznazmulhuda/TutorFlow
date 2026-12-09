import { describe, expect, test } from 'vitest';
import { enrollmentDate, minorUnits, tutorSettingsInput } from './index.ts';

describe('shared domain primitives', () => {
  test('defaults to Bangladesh settings and rejects client ownership fields', () => {
    expect(tutorSettingsInput.parse({})).toEqual({ timezone: 'Asia/Dhaka', currency: 'BDT' });
    expect(tutorSettingsInput.safeParse({ ownerId: 'other' }).success).toBe(false);
    expect(tutorSettingsInput.safeParse({ timezone: 'not/a/timezone' }).success).toBe(false);
  });

  test('keeps amounts as safe integer minor units', () => {
    expect(minorUnits.safeParse(300000).success).toBe(true);
    expect(minorUnits.safeParse(-1).success).toBe(false);
    expect(minorUnits.safeParse(1.25).success).toBe(false);
    expect(minorUnits.safeParse(Number.MAX_SAFE_INTEGER + 1).success).toBe(false);
  });

  test('requires valid date-only values, including leap dates', () => {
    expect(enrollmentDate.safeParse('2028-02-29').success).toBe(true);
    expect(enrollmentDate.safeParse('2027-02-29').success).toBe(false);
    expect(enrollmentDate.safeParse('2026-12-09T10:00:00Z').success).toBe(false);
  });
});

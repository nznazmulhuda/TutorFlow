import { describe, expect, it } from 'vitest';
import { attendanceInput, canRecordAttendance, classSnapshot } from './attendance.ts';

describe('class attendance', () => {
  it('requires valid actual minutes only for a completed class', () => {
    expect(
      attendanceInput.safeParse({ status: 'completed', actualDurationMinutes: 0 }).success,
    ).toBe(false);
    expect(attendanceInput.parse({ status: 'completed', actualDurationMinutes: 50 })).toEqual({
      status: 'completed',
      actualDurationMinutes: 50,
      topic: '',
      notes: '',
      homework: '',
    });
    expect(attendanceInput.safeParse({ status: 'absent', actualDurationMinutes: 50 }).success).toBe(
      false,
    );
  });

  it('permits advance cancellations but not marking a future class taught or absent', () => {
    expect(canRecordAttendance(attendanceInput.parse({ status: 'cancelled' }), 200, 100)).toBe(
      true,
    );
    expect(canRecordAttendance(attendanceInput.parse({ status: 'absent' }), 200, 100)).toBe(false);
    expect(canRecordAttendance(attendanceInput.parse({ status: 'absent' }), 200, 200)).toBe(true);
  });

  it('retains a standalone class snapshot and notes', () => {
    const saved = {
      scheduleId: 'schedule1',
      studentId: 'student1',
      studentName: 'Test Student',
      title: 'Physics',
      timezone: 'Asia/Dhaka',
      localDate: '2026-12-09',
      startsAt: 1_000,
      endsAt: 3_601_000,
      recordedAt: 3_601_000,
      outcome: { status: 'absent', notes: 'Student could not attend.' },
    };
    expect(classSnapshot.parse(JSON.parse(JSON.stringify(saved)))).toEqual(saved);
  });
});

import type { Exam } from './exams.ts';
import type { Homework } from './homework.ts';
import { syllabusProgress, type SyllabusItem } from './syllabus.ts';

export function studentProgress(
  studentId: string,
  data: {
    exams: readonly Exam[];
    homework: readonly Homework[];
    syllabus: readonly SyllabusItem[];
  },
) {
  const exams = data.exams.filter((row) => row.studentId === studentId);
  const homework = data.homework.filter((row) => row.studentId === studentId);
  const syllabus = data.syllabus.filter((row) => row.studentId === studentId);
  // Ungraded exams contribute neither earned marks nor possible marks.
  const totals = exams.reduce(
    (sum, exam) => {
      if (exam.result) {
        sum.earned += exam.result.earnedHundredths;
        sum.possible += exam.maxHundredths;
        sum.graded++;
      }
      return sum;
    },
    { earned: 0, possible: 0, graded: 0 },
  );
  return {
    syllabus: syllabusProgress(syllabus),
    homework: {
      total: homework.length,
      assigned: homework.filter((item) => item.status === 'assigned').length,
      submitted: homework.filter((item) => item.status === 'submitted').length,
      reviewed: homework.filter((item) => item.status === 'reviewed').length,
    },
    exams: {
      total: exams.length,
      graded: totals.graded,
      ungraded: exams.length - totals.graded,
      weightedPercent: totals.possible
        ? Math.round((totals.earned / totals.possible) * 1000) / 10
        : null,
      recent: [...exams].sort((a, b) => b.heldOn.localeCompare(a.heldOn)).slice(0, 5),
    },
  };
}

import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { openStudentStore, type LocalStudent } from '../../src/students/store';
import { useWorkspace } from '../../src/workspace/access';
import { useAppearance } from '../../src/workspace/appearance';
import { WorkspacePage } from '../../src/workspace/page';

type Summary = Awaited<
  ReturnType<Awaited<ReturnType<typeof openStudentStore>>['readStudentProgress']>
>;

export default function ProgressScreen() {
  const { tutorId } = useWorkspace();
  const { palette } = useAppearance();
  const [students, setStudents] = useState<LocalStudent[]>();
  const [selected, select] = useState('');
  const [result, setResult] = useState<{ studentId: string; summary: Summary }>();
  const [error, setError] = useState('');
  const summary = selected === result?.studentId ? result.summary : undefined;

  useFocusEffect(
    useCallback(() => {
      let active = true;
      setResult(undefined);
      setError('');
      void (async () => {
        try {
          const store = await openStudentStore(tutorId);
          const list = await store.list();
          if (!active) return;
          setStudents(list);
          if (selected) {
            const summary = await store.readStudentProgress(selected);
            if (active) setResult({ studentId: selected, summary });
          }
        } catch {
          if (active) setError('Could not read local student progress. Reload and try again.');
        }
      })();
      return () => {
        active = false;
      };
    }, [selected, tutorId]),
  );

  const sections = summary
    ? [
        [
          'Syllabus',
          summary.syllabus.completed + ' of ' + summary.syllabus.total + ' topics completed',
          summary.syllabus.inProgress + ' in progress · ' + summary.syllabus.planned + ' planned',
        ],
        [
          'Homework',
          summary.homework.total + ' assignments',
          summary.homework.reviewed +
            ' reviewed · ' +
            summary.homework.submitted +
            ' submitted · ' +
            summary.homework.assigned +
            ' assigned',
        ],
        [
          'Exam results',
          summary.exams.graded + ' graded · ' + summary.exams.ungraded + ' not graded',
          summary.exams.weightedPercent === null
            ? 'No graded results yet'
            : summary.exams.weightedPercent + '% of available marks across graded exams',
        ],
      ]
    : [];

  return (
    <WorkspacePage title="Student progress">
      <Text style={{ color: palette.secondary }}>
        A read-only summary of saved work for one student.
      </Text>
      <View className="flex-row flex-wrap gap-2">
        {students?.map((item) => (
          <Pressable
            key={item.id}
            accessibilityRole="button"
            accessibilityState={{ selected: selected === item.id }}
            onPress={() => select(item.id)}
            className="min-h-12 justify-center rounded-xl border px-3"
            style={{
              borderColor: selected === item.id ? palette.accent : palette.border,
              backgroundColor: palette.surface,
            }}
          >
            <Text style={{ color: palette.text }}>{item.fullName}</Text>
          </Pressable>
        ))}
      </View>
      {error ? (
        <Text accessibilityRole="alert" style={{ color: palette.danger }}>
          {error}
        </Text>
      ) : (
        !summary && (
          <Text accessibilityLiveRegion="polite" style={{ color: palette.secondary }}>
            {selected || !students
              ? 'Loading local records…'
              : students.length
                ? 'Choose a student.'
                : 'Add a student first.'}
          </Text>
        )
      )}
      {sections.map(([label, line, detail]) => (
        <View
          key={label}
          className="gap-2 rounded-xl border p-4"
          style={{ borderColor: palette.border, backgroundColor: palette.surface }}
        >
          <Text
            accessibilityRole="header"
            className="text-lg font-semibold"
            style={{ color: palette.text }}
          >
            {label}
          </Text>
          <Text style={{ color: palette.text }}>{line}</Text>
          <Text style={{ color: palette.secondary }}>{detail}</Text>
        </View>
      ))}
      {summary?.exams.recent.length ? (
        <View
          className="gap-3 rounded-xl border p-4"
          style={{ borderColor: palette.border, backgroundColor: palette.surface }}
        >
          <Text
            accessibilityRole="header"
            className="text-lg font-semibold"
            style={{ color: palette.text }}
          >
            Recent exams
          </Text>
          {summary.exams.recent.map((exam, index) => (
            <View key={exam.heldOn + ':' + exam.title + ':' + index} className="gap-1">
              <Text style={{ color: palette.text }}>
                {exam.title} · {exam.subject}
              </Text>
              <Text style={{ color: palette.secondary }}>
                {exam.heldOn} ·{' '}
                {exam.result
                  ? exam.result.earnedHundredths / 100 +
                    ' / ' +
                    exam.maxHundredths / 100 +
                    (exam.result.grade ? ' · Grade ' + exam.result.grade : '')
                  : 'Not graded'}
              </Text>
            </View>
          ))}
        </View>
      ) : null}
    </WorkspacePage>
  );
}

import { examInput, parseExamMarks, type Exam } from '@tutorflow/validation';
import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';
import { openStudentStore, type LocalStudent } from '../../src/students/store';
import { useWorkspace } from '../../src/workspace/access';
import { useAppearance } from '../../src/workspace/appearance';
import { WorkspacePage } from '../../src/workspace/page';

type Store = Awaited<ReturnType<typeof openStudentStore>>;

const empty = { subject: '', title: '', heldOn: '', max: '' };

export default function ExamsScreen() {
  const { tutorId } = useWorkspace();
  const { palette } = useAppearance();
  const [store, setStore] = useState<Store>();
  const [students, setStudents] = useState<LocalStudent[]>([]);
  const [selected, select] = useState('');
  const [rows, setRows] = useState<(Exam & { id: string })[]>();
  const [form, setForm] = useState(empty);
  const [editing, setEditing] = useState<{ id: string; earned: string; grade: string }>();
  const [error, setError] = useState('');
  const [storageIssue, setStorageIssue] = useState('');
  const [busy, setBusy] = useState(false);
  const pending = useRef(false);
  const student = students.find((item) => item.id === selected);
  const readOnly = student?.status === 'archived' || !!storageIssue;
  const card = { backgroundColor: palette.surface, borderColor: palette.border };
  const inputStyle = { ...card, color: palette.text };

  useFocusEffect(
    useCallback(() => {
      let active = true;
      let unsubscribe: (() => void) | undefined;
      void (async () => {
        try {
          const opened = await openStudentStore(tutorId);
          if (!active) return;
          unsubscribe = opened.onStorageIssue((message) => {
            if (active) setStorageIssue(message);
          });
          const list = await opened.list();
          if (active) {
            setStudents(list);
            setStore(opened);
          }
        } catch {
          if (active) setError('Could not open local exams. Reload and try again.');
        }
      })();
      return () => {
        active = false;
        unsubscribe?.();
      };
    }, [tutorId]),
  );

  useEffect(() => {
    if (!store || !selected) return;
    let active = true;
    void store.listExams(selected).then(
      (result) => {
        if (active) setRows(result);
      },
      () => {
        if (active) setError('Could not read this student’s exams.');
      },
    );
    return () => {
      active = false;
    };
  }, [selected, store]);

  async function save(work: (opened: Store) => Promise<void>) {
    if (!store || !selected || readOnly || pending.current) return;
    pending.current = true;
    setBusy(true);
    setError('');
    try {
      await work(store);
      setRows(await store.listExams(selected));
    } catch {
      setError('Could not save this exam. Check local storage and try again.');
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  function add() {
    const result = examInput.safeParse({
      studentId: selected,
      subject: form.subject,
      title: form.title,
      heldOn: form.heldOn.trim(),
      maxHundredths: parseExamMarks(form.max),
    });
    if (!result.success) {
      setError('Enter a subject, title, valid date (YYYY-MM-DD), and a positive total up to 1000.');
      return;
    }
    void save(async (opened) => {
      await opened.addExam(result.data);
      setForm(empty);
    });
  }

  function record(row: Exam & { id: string }) {
    if (editing?.id !== row.id) return;
    const earnedHundredths = parseExamMarks(editing.earned);
    if (earnedHundredths === null || earnedHundredths > row.maxHundredths) {
      setError('Enter marks from 0 to the exam total, with up to two decimal places.');
      return;
    }
    const grade = editing.grade;
    void save(async (opened) => {
      await opened.recordExamMarks(selected, row.id, { earnedHundredths, grade });
      setEditing(undefined);
    });
  }

  function field(
    label: string,
    value: string,
    onChangeText: (value: string) => void,
    maxLength: number,
  ) {
    return (
      <TextInput
        accessibilityLabel={label}
        placeholder={label}
        placeholderTextColor={palette.secondary}
        value={value}
        onChangeText={onChangeText}
        maxLength={maxLength}
        editable={!busy}
        className="min-h-12 rounded-xl border px-3"
        style={inputStyle}
      />
    );
  }

  return (
    <WorkspacePage title="Exams">
      <Text style={{ color: palette.secondary }}>
        Track exams, marks and grades per student. Results stay in this browser.
      </Text>
      <View className="flex-row flex-wrap gap-2">
        {students.map((item) => (
          <Pressable
            key={item.id}
            accessibilityRole="button"
            accessibilityState={{ selected: selected === item.id, disabled: busy }}
            disabled={busy}
            className="min-h-12 justify-center rounded-xl border px-3"
            style={{ ...card, borderColor: selected === item.id ? palette.accent : palette.border }}
            onPress={() => {
              if (item.id === selected || pending.current) return;
              setRows(undefined);
              setForm(empty);
              setEditing(undefined);
              setError('');
              select(item.id);
            }}
          >
            <Text style={{ color: palette.text }}>{item.fullName}</Text>
          </Pressable>
        ))}
      </View>
      {!selected && (
        <Text style={{ color: palette.secondary }}>
          {!store
            ? 'Opening local workspace…'
            : students.length
              ? 'Choose a student.'
              : 'Add a student first.'}
        </Text>
      )}
      {(storageIssue || error) && (
        <Text accessibilityRole="alert" style={{ color: palette.danger }}>
          {storageIssue || error}
        </Text>
      )}
      {student && rows && (
        <>
          {!readOnly && (
            <View className="gap-3 rounded-xl border p-4" style={card}>
              <Text
                accessibilityRole="header"
                className="text-lg font-semibold"
                style={{ color: palette.text }}
              >
                Add an exam for {student.fullName}
              </Text>
              {field(
                'Subject',
                form.subject,
                (subject) => setForm((old) => ({ ...old, subject })),
                100,
              )}
              {field(
                'Exam title',
                form.title,
                (title) => setForm((old) => ({ ...old, title })),
                160,
              )}
              {field(
                'Exam date (YYYY-MM-DD)',
                form.heldOn,
                (heldOn) => setForm((old) => ({ ...old, heldOn })),
                10,
              )}
              {field('Total marks', form.max, (max) => setForm((old) => ({ ...old, max })), 7)}
              <Pressable
                accessibilityRole="button"
                disabled={busy}
                onPress={add}
                className="min-h-12 justify-center self-start"
              >
                <Text style={{ color: palette.accent }}>Save exam</Text>
              </Pressable>
            </View>
          )}
          {!rows.length && <Text style={{ color: palette.secondary }}>No exams yet.</Text>}
          {rows.map((row) => (
            <View key={row.id} className="gap-2 rounded-xl border p-4" style={card}>
              <Text
                accessibilityRole="header"
                className="font-semibold text-lg"
                style={{ color: palette.text }}
              >
                {row.title}
              </Text>
              <Text style={{ color: palette.secondary }}>
                {row.subject} · {row.heldOn}
              </Text>
              <Text style={{ color: palette.text }}>
                {row.result
                  ? row.result.earnedHundredths / 100 +
                    ' / ' +
                    row.maxHundredths / 100 +
                    (row.result.grade ? ' · Grade ' + row.result.grade : '')
                  : 'Not graded · Total ' + row.maxHundredths / 100}
              </Text>
              {!readOnly &&
                (editing?.id === row.id ? (
                  <View className="gap-2">
                    {field(
                      'Marks earned',
                      editing.earned,
                      (earned) => setEditing({ ...editing, earned }),
                      7,
                    )}
                    {field(
                      'Grade (optional)',
                      editing.grade,
                      (grade) => setEditing({ ...editing, grade }),
                      20,
                    )}
                    <View className="flex-row gap-4">
                      <Pressable
                        accessibilityRole="button"
                        disabled={busy}
                        onPress={() => record(row)}
                        className="min-h-12 justify-center"
                      >
                        <Text style={{ color: palette.accent }}>Save marks</Text>
                      </Pressable>
                      <Pressable
                        accessibilityRole="button"
                        disabled={busy}
                        onPress={() => setEditing(undefined)}
                        className="min-h-12 justify-center"
                      >
                        <Text style={{ color: palette.secondary }}>Cancel</Text>
                      </Pressable>
                    </View>
                  </View>
                ) : (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={'Record or correct marks for ' + row.title}
                    disabled={busy}
                    onPress={() => {
                      setError('');
                      setEditing({
                        id: row.id,
                        earned: row.result ? String(row.result.earnedHundredths / 100) : '',
                        grade: row.result?.grade ?? '',
                      });
                    }}
                    className="min-h-12 justify-center self-start"
                  >
                    <Text style={{ color: palette.accent }}>
                      {row.result ? 'Correct marks' : 'Record marks'}
                    </Text>
                  </Pressable>
                ))}
            </View>
          ))}
        </>
      )}
    </WorkspacePage>
  );
}

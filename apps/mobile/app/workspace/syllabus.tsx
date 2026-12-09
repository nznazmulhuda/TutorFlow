import {
  syllabusInput,
  syllabusProgress,
  syllabusStatus,
  type SyllabusItem,
  type SyllabusStatus,
} from '@tutorflow/validation';
import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';
import { openStudentStore, type LocalStudent } from '../../src/students/store';
import { useWorkspace } from '../../src/workspace/access';
import { useAppearance } from '../../src/workspace/appearance';
import { WorkspacePage } from '../../src/workspace/page';

type Store = Awaited<ReturnType<typeof openStudentStore>>;

const labels: Record<SyllabusStatus, string> = {
  planned: 'Planned',
  in_progress: 'In progress',
  completed: 'Completed',
};

export default function SyllabusScreen() {
  const { tutorId } = useWorkspace();
  const { palette } = useAppearance();
  const [store, setStore] = useState<Store>();
  const [students, setStudents] = useState<LocalStudent[]>([]);
  const [selected, select] = useState('');
  const [rows, setRows] = useState<(SyllabusItem & { id: string })[]>();
  const [topic, setTopic] = useState('');
  const [subject, setSubject] = useState('');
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
          if (active) setError('Could not open the local syllabus. Reload and try again.');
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
    void store.listSyllabus(selected).then(
      (result) => {
        if (active) setRows(result);
      },
      () => {
        if (active) setError('Could not read this student’s syllabus.');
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
      setRows(await store.listSyllabus(selected));
    } catch {
      setError('Could not update the syllabus. Check local storage and try again.');
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  function add() {
    const result = syllabusInput.safeParse({ studentId: selected, subject, topic });
    if (!result.success) {
      setError('Enter both a subject and a topic.');
      return;
    }
    void save(async (opened) => {
      await opened.addSyllabusTopic(result.data);
      setTopic('');
      setSubject('');
    });
  }

  const summary = syllabusProgress(rows ?? []);

  return (
    <WorkspacePage title="Syllabus">
      <Text style={{ color: palette.secondary }}>
        Track topics and progress per student. Changes stay in this browser.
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
              setTopic('');
              setSubject('');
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
          {readOnly ? (
            <Text style={{ color: palette.secondary }}>
              Syllabus is read-only for this student right now.
            </Text>
          ) : (
            <View className="gap-3 rounded-xl border p-4" style={card}>
              <Text
                accessibilityRole="header"
                className="text-lg font-semibold"
                style={{ color: palette.text }}
              >
                Add a topic for {student.fullName}
              </Text>
              <TextInput
                accessibilityLabel="Subject"
                placeholder="Subject"
                placeholderTextColor={palette.secondary}
                value={subject}
                onChangeText={setSubject}
                editable={!busy}
                maxLength={100}
                className="min-h-12 rounded-xl border px-3"
                style={inputStyle}
              />
              <TextInput
                accessibilityLabel="Topic"
                placeholder="Topic"
                placeholderTextColor={palette.secondary}
                value={topic}
                onChangeText={setTopic}
                editable={!busy}
                maxLength={160}
                className="min-h-12 rounded-xl border px-3"
                style={inputStyle}
              />
              <Pressable
                accessibilityRole="button"
                disabled={busy}
                onPress={add}
                className="min-h-12 justify-center self-start"
              >
                <Text className="font-semibold" style={{ color: palette.accent }}>
                  Save topic
                </Text>
              </Pressable>
            </View>
          )}
          <Text accessibilityLiveRegion="polite" style={{ color: palette.secondary }}>
            {summary.completed} of {summary.total} completed · {summary.inProgress} in progress ·{' '}
            {summary.planned} planned
          </Text>
          {!rows.length && (
            <Text style={{ color: palette.secondary }}>No syllabus topics yet.</Text>
          )}
          {rows.map((row) => (
            <View key={row.id} className="gap-2 rounded-xl border p-4" style={card}>
              <Text
                accessibilityRole="header"
                className="font-semibold text-lg"
                style={{ color: palette.text }}
              >
                {row.topic}
              </Text>
              <Text style={{ color: palette.secondary }}>
                {row.subject} · {labels[row.status]}
              </Text>
              {!readOnly && (
                <View className="flex-row flex-wrap gap-2">
                  {syllabusStatus.options
                    .filter((status) => status !== row.status)
                    .map((status) => (
                      <Pressable
                        key={status}
                        accessibilityRole="button"
                        accessibilityLabel={row.topic + ': set to ' + labels[status]}
                        disabled={busy}
                        onPress={() =>
                          void save((opened) =>
                            opened.updateSyllabusStatus(selected, row.id, row.status, status),
                          )
                        }
                        className="min-h-12 justify-center rounded-xl border px-3"
                        style={card}
                      >
                        <Text style={{ color: palette.accent }}>{labels[status]}</Text>
                      </Pressable>
                    ))}
                </View>
              )}
            </View>
          ))}
        </>
      )}
    </WorkspacePage>
  );
}

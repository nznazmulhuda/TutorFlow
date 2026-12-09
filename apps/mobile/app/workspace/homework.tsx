import { homeworkInput, nextHomeworkStatus, type Homework } from '@tutorflow/validation';
import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';
import { openStudentStore, type LocalStudent } from '../../src/students/store';
import { useWorkspace } from '../../src/workspace/access';
import { useAppearance } from '../../src/workspace/appearance';
import { WorkspacePage } from '../../src/workspace/page';

type Store = Awaited<ReturnType<typeof openStudentStore>>;

export default function HomeworkScreen() {
  const { tutorId } = useWorkspace();
  const { palette } = useAppearance();
  const [store, setStore] = useState<Store>();
  const [students, setStudents] = useState<LocalStudent[]>([]);
  const [selected, select] = useState('');
  const [rows, setRows] = useState<(Homework & { id: string })[]>();
  const [title, setTitle] = useState('');
  const [instructions, setInstructions] = useState('');
  const [dueOn, setDueOn] = useState('');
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
          if (active) setError('Could not open local homework. Reload and try again.');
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
    void store.listHomework(selected).then(
      (result) => {
        if (active) setRows(result);
      },
      () => {
        if (active) setError('Could not read this student’s homework.');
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
      setRows(await store.listHomework(selected));
    } catch {
      setError('Could not update homework. Check local storage and try again.');
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  function add() {
    const result = homeworkInput.safeParse({
      studentId: selected,
      title,
      instructions,
      dueOn: dueOn.trim() || null,
    });
    if (!result.success) {
      setError('Enter a title and use YYYY-MM-DD for the optional due date.');
      return;
    }
    void save(async (opened) => {
      await opened.addHomework(result.data);
      setTitle('');
      setInstructions('');
      setDueOn('');
    });
  }

  return (
    <WorkspacePage title="Homework">
      <Text style={{ color: palette.secondary }}>
        Track assignments per student. Homework stays in this browser.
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
              setTitle('');
              setInstructions('');
              setDueOn('');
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
              Homework is read-only for this student right now.
            </Text>
          ) : (
            <View className="gap-3 rounded-xl border p-4" style={card}>
              <Text
                accessibilityRole="header"
                className="text-lg font-semibold"
                style={{ color: palette.text }}
              >
                Add homework for {student.fullName}
              </Text>
              <TextInput
                accessibilityLabel="Homework title"
                placeholder="Homework title"
                placeholderTextColor={palette.secondary}
                value={title}
                onChangeText={setTitle}
                editable={!busy}
                maxLength={160}
                className="min-h-12 rounded-xl border px-3"
                style={inputStyle}
              />
              <TextInput
                accessibilityLabel="Instructions"
                placeholder="Instructions (optional)"
                placeholderTextColor={palette.secondary}
                value={instructions}
                onChangeText={setInstructions}
                editable={!busy}
                maxLength={4000}
                multiline
                className="min-h-20 rounded-xl border p-3"
                style={inputStyle}
              />
              <TextInput
                accessibilityLabel="Due date (YYYY-MM-DD)"
                placeholder="Due date (YYYY-MM-DD, optional)"
                placeholderTextColor={palette.secondary}
                value={dueOn}
                onChangeText={setDueOn}
                editable={!busy}
                maxLength={10}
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
                  Save assignment
                </Text>
              </Pressable>
            </View>
          )}
          {!rows.length && <Text style={{ color: palette.secondary }}>No assignments yet.</Text>}
          {rows.map((row) => {
            const next = nextHomeworkStatus(row.status);
            return (
              <View key={row.id} className="gap-2 rounded-xl border p-4" style={card}>
                <Text
                  accessibilityRole="header"
                  className="font-semibold text-lg"
                  style={{ color: palette.text }}
                >
                  {row.title}
                </Text>
                <Text className="capitalize" style={{ color: palette.secondary }}>
                  {row.status}
                  {row.dueOn ? ' · Due ' + row.dueOn : ''}
                </Text>
                {row.instructions ? (
                  <Text style={{ color: palette.text }}>{row.instructions}</Text>
                ) : null}
                {next && !readOnly && (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={'Mark ' + row.title + ' as ' + next}
                    disabled={busy}
                    className="min-h-12 justify-center self-start"
                    onPress={() =>
                      void save((opened) => opened.advanceHomework(selected, row.id, row.status))
                    }
                  >
                    <Text style={{ color: palette.accent }}>Mark as {next}</Text>
                  </Pressable>
                )}
              </View>
            );
          })}
        </>
      )}
    </WorkspacePage>
  );
}

import { guardianCreate } from '@tutorflow/validation';
import { useEffect, useRef, useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';
import { MainButton } from '../auth/auth-controls';
import { useAppearance } from '../workspace/appearance';
import type { LocalGuardian, LocalStudent, openStudentStore } from './store';

type Store = Awaited<ReturnType<typeof openStudentStore>>;
const empty = { fullName: '', phone: '', relationship: '' };
const fields = [
  { key: 'fullName', label: 'Guardian name' },
  { key: 'phone', label: 'Guardian phone' },
  { key: 'relationship', label: 'Relationship to student' },
] as const;

export function GuardianPanel({
  student,
  store,
  blocked,
  onBack,
  onChange,
}: {
  student: LocalStudent;
  store: Store;
  blocked: boolean;
  onBack: () => void;
  onChange: () => void;
}) {
  const { palette } = useAppearance();
  const [rows, setRows] = useState<LocalGuardian[]>();
  const [draft, setDraft] = useState<{ id?: string; values: typeof empty }>();
  const [remove, setRemove] = useState<LocalGuardian>();
  const [busy, setBusy] = useState(false);
  const running = useRef(false);
  const [error, setError] = useState<string>();
  const readonly = blocked || student.status === 'archived';

  useEffect(() => {
    let cancelled = false;
    void store.listGuardians(student.id).then(
      (result) => {
        if (!cancelled) setRows(result);
      },
      () => {
        if (!cancelled) setError('Could not open guardians. Return to Students and try again.');
      },
    );
    return () => {
      cancelled = true;
    };
  }, [store, student.id]);

  async function run(work: () => Promise<void>) {
    if (running.current || readonly) return;
    running.current = true;
    setBusy(true);
    setError(undefined);
    try {
      await work();
      setRows(await store.listGuardians(student.id));
      onChange();
      setDraft(undefined);
      setRemove(undefined);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not update this guardian.');
    } finally {
      running.current = false;
      setBusy(false);
    }
  }

  function save() {
    if (!draft) return;
    const result = guardianCreate.safeParse(draft.values);
    if (!result.success) {
      const issue = result.error.issues[0];
      setError(
        issue?.path[0] === 'fullName'
          ? 'Enter the guardian’s name.'
          : (issue?.message ?? 'Check the guardian details.'),
      );
      return;
    }
    void run(() => store.saveGuardian(student.id, result.data, draft.id));
  }

  const surface = { borderColor: palette.border, backgroundColor: palette.surface };
  function action(label: string, onPress: () => void, disabled = false) {
    return (
      <Pressable
        accessibilityRole="button"
        disabled={disabled || busy}
        onPress={onPress}
        className="min-h-12 self-start justify-center py-2"
      >
        <Text style={{ color: palette.accent }} className="font-semibold">
          {label}
        </Text>
      </Pressable>
    );
  }

  return (
    <View className="gap-3">
      {action('Back to student list', onBack)}
      <Text
        accessibilityRole="header"
        className="text-xl font-semibold"
        style={{ color: palette.text }}
      >
        Guardians for {student.fullName}
      </Text>
      {readonly && (
        <Text style={{ color: palette.secondary }}>
          Guardian records are read-only while editing is unavailable.
        </Text>
      )}
      {!rows && !error && (
        <Text style={{ color: palette.secondary }}>Opening guardian records…</Text>
      )}
      {rows && !draft && !remove && (
        <>
          {!readonly && (
            <MainButton
              label="Add guardian"
              onPress={() => {
                setError(undefined);
                setDraft({ values: { ...empty } });
              }}
            />
          )}
          {rows.length === 0 && (
            <Text style={{ color: palette.secondary }}>No guardians linked.</Text>
          )}
          {rows.map((guardian) => (
            <View key={guardian.id} className="gap-1 rounded-xl border p-4" style={surface}>
              <Text className="font-semibold text-base" style={{ color: palette.text }}>
                {guardian.fullName}
              </Text>
              {!!guardian.phone && (
                <Text style={{ color: palette.secondary }}>{guardian.phone}</Text>
              )}
              {!!guardian.relationship && (
                <Text style={{ color: palette.secondary }}>{guardian.relationship}</Text>
              )}
              {!readonly && (
                <View className="flex-row flex-wrap gap-4">
                  {action(`Edit ${guardian.fullName}`, () => {
                    setError(undefined);
                    setDraft({
                      id: guardian.id,
                      values: {
                        fullName: guardian.fullName,
                        phone: guardian.phone ?? '',
                        relationship: guardian.relationship ?? '',
                      },
                    });
                  })}
                  {action(`Remove ${guardian.fullName}`, () => {
                    setError(undefined);
                    setRemove(guardian);
                  })}
                </View>
              )}
            </View>
          ))}
        </>
      )}
      {draft && (
        <View className="gap-3">
          {fields.map(({ key, label }) => (
            <View key={key} className="gap-2">
              <Text className="font-semibold" style={{ color: palette.text }}>
                {label}
              </Text>
              <TextInput
                className="min-h-12 rounded-xl border px-4 py-3 text-base"
                accessibilityLabel={label}
                editable={!readonly && !busy}
                value={draft.values[key]}
                keyboardType={key === 'phone' ? 'phone-pad' : 'default'}
                style={{ ...surface, color: palette.text }}
                onChangeText={(value) =>
                  setDraft(
                    (previous) =>
                      previous && { ...previous, values: { ...previous.values, [key]: value } },
                  )
                }
              />
            </View>
          ))}
          <MainButton
            label={busy ? 'Saving…' : 'Save guardian'}
            disabled={busy || readonly}
            onPress={save}
          />
          {action('Cancel editing guardian', () => {
            setError(undefined);
            setDraft(undefined);
          })}
        </View>
      )}
      {remove && (
        <View className="gap-3 rounded-xl border p-4" style={surface}>
          <Text
            accessibilityRole="header"
            style={{ color: palette.text }}
            className="text-lg font-semibold"
          >
            Remove {remove.fullName}?
          </Text>
          <Text style={{ color: palette.secondary }}>
            This removes the guardian from this student. The student record stays.
          </Text>
          <MainButton
            label="Confirm guardian removal"
            disabled={busy || readonly}
            onPress={() => void run(() => store.removeGuardian(student.id, remove.id))}
          />
          {action('Keep guardian', () => {
            setError(undefined);
            setRemove(undefined);
          })}
        </View>
      )}
      {error && (
        <Text accessibilityRole="alert" style={{ color: palette.danger }}>
          {error}
        </Text>
      )}
    </View>
  );
}

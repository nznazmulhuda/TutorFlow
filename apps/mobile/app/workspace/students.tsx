import { studentCreate, type StudentCreate } from '@tutorflow/validation';
import { useCallback, useEffect, useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';
import { useStudentSync } from '../../src/sync/use-student-sync';
import { MainButton } from '../../src/auth/auth-controls';
import { GuardianPanel } from '../../src/students/guardian-panel';
import { openStudentStore, type LocalStudent } from '../../src/students/store';
import { useWorkspace } from '../../src/workspace/access';
import { useAppearance } from '../../src/workspace/appearance';
import { WorkspacePage } from '../../src/workspace/page';

const fields = [
  { name: 'fullName', label: 'Full name' },
  { name: 'phone', label: 'Phone' },
  { name: 'institution', label: 'School or institution' },
  { name: 'grade', label: 'Class or grade' },
  { name: 'address', label: 'Address' },
  { name: 'enrollmentDate', label: 'Start date (YYYY-MM-DD)' },
  { name: 'notes', label: 'Notes' },
] as const;

type Draft = Record<(typeof fields)[number]['name'] | 'fee', string>;
type Store = Awaited<ReturnType<typeof openStudentStore>>;
const empty: Draft = {
  fullName: '',
  phone: '',
  institution: '',
  grade: '',
  address: '',
  enrollmentDate: '',
  notes: '',
  fee: '',
};

function editDraft(row: LocalStudent): Draft {
  const values = { ...empty };
  for (const { name } of fields) values[name] = row[name] ?? '';
  if (row.monthlyFeeMinor !== null) {
    const cents = BigInt(row.monthlyFeeMinor);
    values.fee = `${cents / 100n}.${String(cents % 100n).padStart(2, '0')}`;
  }
  return values;
}

function amountInMinorUnits(value: string) {
  const amount = value.trim();
  if (!amount) return null;
  if (!/^\d+(\.\d{1,2})?$/.test(amount) || amount.length > 17) {
    throw new Error('Enter a nonnegative BDT amount with up to two decimal places.');
  }
  const [whole, fraction = ''] = amount.split('.');
  const cents = BigInt(whole) * 100n + BigInt(fraction.padEnd(2, '0'));
  if (cents > BigInt(Number.MAX_SAFE_INTEGER)) throw new Error('The monthly fee is too large.');
  return Number(cents);
}

export default function StudentsScreen() {
  const { tutorId, getIdToken } = useWorkspace();
  const { palette } = useAppearance();
  const [store, setStore] = useState<Store>();
  const [rows, setRows] = useState<LocalStudent[]>([]);
  const [form, setForm] = useState<{ id?: string; draft: Draft }>();
  const [guardianStudent, setGuardianStudent] = useState<LocalStudent>();
  const [search, setSearch] = useState('');
  const [archived, setArchived] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [storageIssue, setStorageIssue] = useState<string>();
  const [retry, setRetry] = useState(0);
  const refreshStudents = useCallback(async () => {
    if (store) setRows(await store.list());
  }, [store]);
  const { status: syncStatus, trigger: triggerSync } = useStudentSync(
    store,
    getIdToken,
    refreshStudents,
  );

  useEffect(() => {
    let stopped = false;
    let unsubscribe: (() => void) | undefined;
    setStore(undefined);
    setError(undefined);
    setStorageIssue(undefined);
    void openStudentStore(tutorId)
      .then(async (opened) => {
        if (stopped) return;
        unsubscribe = opened.onStorageIssue(setStorageIssue);
        const saved = await opened.list();
        if (!stopped) {
          setRows(saved);
          setStore(opened);
        }
      })
      .catch((reason: unknown) => {
        if (!stopped)
          setStorageIssue(
            reason instanceof Error ? reason.message : 'Could not open student storage.',
          );
      });
    return () => {
      stopped = true;
      unsubscribe?.();
    };
  }, [tutorId, retry]);

  async function run(work: (database: Store) => Promise<void>) {
    if (!store || busy || storageIssue) return;
    setError(undefined);
    setBusy(true);
    try {
      await work(store);
      setRows(await store.list());
      triggerSync(500);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not save the student.');
    } finally {
      setBusy(false);
    }
  }

  function save() {
    if (!form) return;
    void run(async (database) => {
      const { fee, ...draft } = form.draft;
      const input: StudentCreate = {
        ...draft,
        enrollmentDate: draft.enrollmentDate.trim() || null,
        monthlyFeeMinor: amountInMinorUnits(fee),
      };
      const parsed = studentCreate.safeParse(input);
      if (!parsed.success) {
        const issue = parsed.error.issues[0];
        const key = issue?.path[0];
        const label = fields.find((field) => field.name === key)?.label ?? 'Student details';
        throw new Error(
          key === 'fullName'
            ? 'Enter the student’s name.'
            : `${label}: ${issue?.message ?? 'Check this field.'}`,
        );
      }
      if (form.id) await database.update(form.id, input);
      else await database.create(input);
      setForm(undefined);
    });
  }

  const matching = rows.filter(
    (row) =>
      (row.status === 'archived') === archived &&
      [row.fullName, row.phone, row.institution, row.grade].some((value) =>
        value?.toLowerCase().includes(search.trim().toLowerCase()),
      ),
  );
  const inputStyle = {
    color: palette.text,
    borderColor: palette.border,
    backgroundColor: palette.surface,
  };
  const inputClass = 'min-h-12 rounded-xl border px-4 py-3 text-base';

  return (
    <WorkspacePage title="Students">
      <Text style={{ color: palette.secondary }} className="text-base leading-6">
        {syncStatus === 'disabled'
          ? 'Student records are stored in this browser. Cloud sync is disabled.'
          : (
              {
                waiting: 'Waiting to sync local records.',
                syncing: 'Syncing to TutorFlow…',
                synced: 'Sync completed.',
                offline: 'Offline. Changes stay in this browser.',
                error: 'Could not sync. Local changes are kept.',
              } as const
            )[syncStatus]}
      </Text>
      {store && syncStatus !== 'disabled' && (
        <MainButton
          label="Sync now"
          disabled={syncStatus === 'syncing' || syncStatus === 'offline' || !!storageIssue}
          onPress={() => triggerSync()}
        />
      )}
      {storageIssue && (
        <View className="gap-3">
          <Text accessibilityRole="alert" style={{ color: palette.danger }}>
            {storageIssue}
          </Text>
          {!store && <MainButton label="Retry storage" onPress={() => setRetry((n) => n + 1)} />}
        </View>
      )}
      {!store && !storageIssue && (
        <Text style={{ color: palette.secondary }}>Opening student records…</Text>
      )}
      {store && guardianStudent && (
        <GuardianPanel
          key={guardianStudent.id}
          student={guardianStudent}
          store={store}
          blocked={!!storageIssue}
          onChange={() => triggerSync(500)}
          onBack={() => setGuardianStudent(undefined)}
        />
      )}
      {store && !form && !guardianStudent && (
        <>
          {!archived && (
            <MainButton
              label="Add student"
              disabled={!!storageIssue}
              onPress={() => {
                setError(undefined);
                setForm({ draft: { ...empty } });
              }}
            />
          )}
          <TextInput
            accessibilityLabel="Search students"
            placeholder="Search by name, phone, school, or grade"
            placeholderTextColor={palette.secondary}
            style={inputStyle}
            className={inputClass}
            value={search}
            onChangeText={setSearch}
          />
          <Pressable
            accessibilityRole="button"
            onPress={() => setArchived((value) => !value)}
            className="min-h-12 self-start justify-center"
          >
            <Text style={{ color: palette.accent }} className="font-semibold">
              {archived ? 'Show current students' : 'Show archived students'}
            </Text>
          </Pressable>
          {matching.length === 0 && (
            <Text style={{ color: palette.secondary }}>
              {search
                ? 'No students match your search.'
                : archived
                  ? 'No archived students.'
                  : 'No students yet.'}
            </Text>
          )}
          {matching.map((row) => (
            <View key={row.id} className="gap-2 rounded-xl border p-4" style={inputStyle}>
              <Text
                accessibilityRole="header"
                className="text-lg font-semibold"
                style={{ color: palette.text }}
              >
                {row.fullName}
              </Text>
              {!!row.phone && <Text style={{ color: palette.secondary }}>{row.phone}</Text>}
              {!!row.institution && (
                <Text style={{ color: palette.secondary }}>{row.institution}</Text>
              )}
              <View className="flex-row flex-wrap gap-4">
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Guardians for ${row.fullName}`}
                  disabled={busy}
                  className="min-h-12 justify-center"
                  onPress={() => {
                    setError(undefined);
                    setGuardianStudent(row);
                  }}
                >
                  <Text style={{ color: palette.accent }}>Guardians</Text>
                </Pressable>
                {!archived && (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`Edit ${row.fullName}`}
                    disabled={busy || !!storageIssue}
                    className="min-h-12 justify-center"
                    onPress={() => {
                      setError(undefined);
                      setForm({ id: row.id, draft: editDraft(row) });
                    }}
                  >
                    <Text style={{ color: palette.accent }}>Edit</Text>
                  </Pressable>
                )}
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`${archived ? 'Restore' : 'Archive'} ${row.fullName}`}
                  disabled={busy || !!storageIssue}
                  className="min-h-12 justify-center"
                  onPress={() => void run((database) => database.setArchived(row.id, !archived))}
                >
                  <Text style={{ color: palette.accent }}>{archived ? 'Restore' : 'Archive'}</Text>
                </Pressable>
              </View>
            </View>
          ))}
        </>
      )}
      {form && (
        <View className="gap-3">
          <Text
            accessibilityRole="header"
            style={{ color: palette.text }}
            className="text-xl font-semibold"
          >
            {form.id ? 'Edit student' : 'New student'}
          </Text>
          {fields.map(({ name, label }) => (
            <View key={name} className="gap-2">
              <Text style={{ color: palette.text }} className="font-semibold">
                {label}
              </Text>
              <TextInput
                accessibilityLabel={label}
                style={inputStyle}
                className={inputClass}
                value={form.draft[name]}
                editable={!busy}
                multiline={name === 'notes' || name === 'address'}
                keyboardType={name === 'phone' ? 'phone-pad' : 'default'}
                onChangeText={(value) =>
                  setForm(
                    (previous) =>
                      previous && { ...previous, draft: { ...previous.draft, [name]: value } },
                  )
                }
              />
            </View>
          ))}
          <Text style={{ color: palette.text }} className="font-semibold">
            Monthly fee (BDT)
          </Text>
          <TextInput
            accessibilityLabel="Monthly fee (BDT)"
            style={inputStyle}
            className={inputClass}
            value={form.draft.fee}
            editable={!busy}
            keyboardType="decimal-pad"
            onChangeText={(fee) =>
              setForm((previous) => previous && { ...previous, draft: { ...previous.draft, fee } })
            }
          />
          <MainButton
            label={busy ? 'Saving…' : 'Save student'}
            disabled={busy || !!storageIssue}
            onPress={save}
          />
          <Pressable
            accessibilityRole="button"
            disabled={busy}
            onPress={() => {
              setForm(undefined);
              setError(undefined);
            }}
            className="min-h-12 self-start justify-center"
          >
            <Text style={{ color: palette.accent }}>Cancel</Text>
          </Pressable>
        </View>
      )}
      {error && (
        <Text accessibilityRole="alert" style={{ color: palette.danger }}>
          {error}
        </Text>
      )}
    </WorkspacePage>
  );
}

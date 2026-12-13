import { studentCreate, type StudentCreate } from '@tutorflow/validation';
import { useCallback, useEffect, useState } from 'react';
import { Linking, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { useRouter } from 'expo-router';
import { DateField } from '../../src/ui/date-field';
import { useStudentSync } from '../../src/sync/use-student-sync';
import { Choice, taka } from '../../src/billing/controls';
import { Icon } from '../../src/workspace/icon';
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
  { name: 'enrollmentDate', label: 'Start date' },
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

function Avatar({ name, color, large }: { name: string; color: string; large?: boolean }) {
  const initials = name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0])
    .join('')
    .toUpperCase();
  return (
    <View
      className={
        large
          ? 'h-[76px] w-[76px] items-center justify-center rounded-full'
          : 'h-10 w-10 items-center justify-center rounded-full'
      }
      style={{ backgroundColor: color + '30' }}
    >
      <Text className={large ? 'text-[26px] font-bold' : 'font-bold'} style={{ color }}>
        {initials}
      </Text>
    </View>
  );
}

export default function StudentsScreen() {
  const { tutorId, getIdToken } = useWorkspace();
  const { palette } = useAppearance();
  const router = useRouter();
  const [shown, setShown] = useState(40);
  const [store, setStore] = useState<Store>();
  const [rows, setRows] = useState<LocalStudent[]>([]);
  const [form, setForm] = useState<{ id?: string; draft: Draft }>();
  const [guardianStudent, setGuardianStudent] = useState<LocalStudent>();
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<'all' | LocalStudent['status']>('all');
  const [selectedId, setSelectedId] = useState('');
  const selected = rows.find((row) => row.id === selectedId);
  const archived = filter === 'archived';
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
      (filter === 'all' ? row.status !== 'archived' : row.status === filter) &&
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
    <WorkspacePage
      title={form ? (form.id ? 'Edit student' : 'New student') : selected ? 'Student' : 'Students'}
      onBack={
        guardianStudent || form || selected
          ? () => {
              setError(undefined);
              if (guardianStudent) setGuardianStudent(undefined);
              else if (form) setForm(undefined);
              else setSelectedId('');
            }
          : undefined
      }
      backLabel={
        guardianStudent ? 'Back to student' : form ? 'Close student form' : 'Back to students'
      }
      transitionKey={form ? 'form' : guardianStudent ? 'guardians' : selectedId || 'list'}
      floating={
        store &&
        !form &&
        !guardianStudent &&
        !selected &&
        !archived && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Add student"
            disabled={!!storageIssue}
            onPress={() => {
              setError(undefined);
              setForm({ draft: { ...empty } });
            }}
            className="h-14 w-14 items-center justify-center rounded-full active:opacity-75"
            style={{ backgroundColor: palette.accent }}
          >
            <Icon name="plus" color={palette.background} size={25} />
          </Pressable>
        )
      }
    >
      {(syncStatus === 'syncing' || syncStatus === 'error') && (
        <Text
          accessibilityLiveRegion="polite"
          style={{ color: palette.secondary }}
          className="text-xs"
        >
          {syncStatus === 'syncing'
            ? 'Syncing to TutorFlow…'
            : 'Could not sync. Local changes are kept.'}
        </Text>
      )}

      {store && syncStatus !== 'disabled' && !form && !selected && (
        <Pressable
          accessibilityRole="button"
          disabled={syncStatus === 'syncing' || syncStatus === 'offline' || !!storageIssue}
          onPress={() => triggerSync()}
          className="min-h-11 justify-center self-end"
        >
          <Text
            className="font-semibold"
            style={{
              color:
                syncStatus === 'syncing' || syncStatus === 'offline'
                  ? palette.secondary
                  : palette.accent,
            }}
          >
            Sync now
          </Text>
        </Pressable>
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
      {store &&
        !form &&
        !guardianStudent &&
        (selected ? (
          <>
            <View className="items-center gap-2 py-3">
              <Avatar name={selected.fullName} color={palette.accent} large />
              <Text
                accessibilityRole="header"
                className="text-2xl font-bold"
                style={{ color: palette.text }}
              >
                {selected.fullName}
              </Text>
              {!!selected.grade && (
                <Text style={{ color: palette.secondary }}>{selected.grade}</Text>
              )}
            </View>
            <View className="flex-row gap-2">
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={'Guardians for ' + selected.fullName}
                disabled={busy}
                onPress={() => {
                  setError(undefined);
                  setGuardianStudent(selected);
                }}
                className="min-h-14 flex-1 items-center justify-center gap-1 rounded-xl"
                style={{ backgroundColor: palette.surface }}
              >
                <Icon name="students" color={palette.accent} size={17} />
                <Text style={{ color: palette.accent }}>Guardians</Text>
              </Pressable>
              {selected.status !== 'archived' && (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={'Edit ' + selected.fullName}
                  disabled={busy || !!storageIssue}
                  onPress={() => {
                    setError(undefined);
                    setForm({ id: selected.id, draft: editDraft(selected) });
                  }}
                  className="min-h-14 flex-1 items-center justify-center gap-1 rounded-xl"
                  style={{ backgroundColor: palette.surface }}
                >
                  <Icon name="more" color={palette.accent} size={17} />
                  <Text style={{ color: palette.accent }}>Edit</Text>
                </Pressable>
              )}
            </View>
            {!!selected.phone && (
              <View className="flex-row gap-2">
                {(['Call', 'Message'] as const).map((action) => (
                  <View key={action} className="flex-1">
                    <Choice
                      title={action}
                      label={action + ' ' + selected.fullName}
                      onPress={() =>
                        void Linking.openURL(
                          (action === 'Call' ? 'tel:' : 'sms:') +
                            selected.phone!.replace(/[^\d+]/g, ''),
                        ).catch(() => setError('This device cannot open that action.'))
                      }
                    />
                  </View>
                ))}
              </View>
            )}
            <View className="flex-row gap-2">
              {(['payments', 'homework', 'progress'] as const).map((screen) => (
                <View key={screen} className="flex-1">
                  <Choice
                    title={screen[0].toUpperCase() + screen.slice(1)}
                    label={screen + ' for ' + selected.fullName}
                    onPress={() =>
                      router.navigate({
                        pathname: `/workspace/${screen}`,
                        params: { student: selected.id },
                      })
                    }
                  />
                </View>
              ))}
            </View>
            {selected.status !== 'archived' && (
              <View className="gap-2">
                <View
                  accessibilityRole="radiogroup"
                  accessibilityLabel="Student status"
                  className="flex-row flex-wrap gap-2"
                >
                  {(['active', 'paused', 'discontinued'] as const).map((status) => {
                    const isChosen = selected.status === status;
                    return (
                      <Pressable
                        key={status}
                        accessibilityRole="radio"
                        accessibilityLabel={status[0].toUpperCase() + status.slice(1)}
                        aria-checked={isChosen}
                        accessibilityState={{ checked: isChosen, disabled: busy }}
                        disabled={busy || !!storageIssue}
                        onPress={() =>
                          void run((database) => database.setStatus(selected.id, status))
                        }
                        className="min-h-11 justify-center rounded-full border px-4"
                        style={{
                          borderColor: isChosen ? palette.accent : palette.border,
                          backgroundColor: palette.surface,
                        }}
                      >
                        <Text
                          className="text-sm font-semibold capitalize"
                          style={{ color: isChosen ? palette.accent : palette.text }}
                        >
                          {status}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
                {selected.status !== 'active' && (
                  <Text className="text-xs" style={{ color: palette.secondary }}>
                    Home and reminders skip this student’s upcoming classes. Billing is not changed.
                    Check this student in Payments.
                  </Text>
                )}
              </View>
            )}
            <Text className="text-base font-bold" style={{ color: palette.accent }}>
              Overview
            </Text>
            <View className="rounded-xl px-4" style={{ backgroundColor: palette.surface }}>
              {[
                ['Phone', selected.phone],
                ['Institution', selected.institution],
                [
                  'Monthly fee',
                  selected.monthlyFeeMinor === null ? null : taka(selected.monthlyFeeMinor),
                ],
                ['Notes', selected.notes],
              ].map(([label, value], i) => (
                <View
                  key={label}
                  className="flex-row justify-between gap-3 py-3.5"
                  style={{ borderTopWidth: i ? 1 : 0, borderTopColor: palette.border }}
                >
                  <Text style={{ color: palette.secondary }}>{label}</Text>
                  <Text
                    className="max-w-[67%] text-right font-medium"
                    style={{ color: palette.text }}
                  >
                    {value || '—'}
                  </Text>
                </View>
              ))}
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={
                (selected.status === 'archived' ? 'Restore ' : 'Archive ') + selected.fullName
              }
              disabled={busy || !!storageIssue}
              className="min-h-11 justify-center self-start"
              onPress={() =>
                void run(async (database) => {
                  await database.setArchived(selected.id, selected.status !== 'archived');
                  setSelectedId('');
                })
              }
            >
              <Text style={{ color: palette.secondary }}>
                {selected.status === 'archived' ? 'Restore student' : 'Archive student'}
              </Text>
            </Pressable>
          </>
        ) : (
          <>
            <View className="relative justify-center">
              <View className="absolute left-3 z-10" pointerEvents="none">
                <Icon name="search" size={18} color={palette.secondary} />
              </View>
              <TextInput
                accessibilityLabel="Search students"
                placeholder="Search students…"
                placeholderTextColor={palette.secondary}
                style={inputStyle}
                className={inputClass + ' pl-10'}
                value={search}
                onChangeText={setSearch}
                returnKeyType="search"
                autoCorrect={false}
              />
            </View>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={{ gap: 8 }}
            >
              {(['all', 'active', 'paused', 'discontinued', 'archived'] as const).map((mode) => {
                const isChosen = filter === mode;
                const count = rows.filter((row) =>
                  mode === 'all' ? row.status !== 'archived' : row.status === mode,
                ).length;
                return (
                  <Pressable
                    key={mode}
                    accessibilityRole="button"
                    accessibilityState={{ selected: isChosen }}
                    onPress={() => setFilter(mode)}
                    className="min-h-10 justify-center rounded-full px-3"
                    style={{ backgroundColor: isChosen ? palette.accent : palette.surface }}
                  >
                    <Text
                      className="text-xs font-semibold capitalize"
                      style={{ color: isChosen ? palette.background : palette.text }}
                    >
                      {mode} ({count})
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>
            {matching.length === 0 && (
              <Text style={{ color: palette.secondary }}>
                {search
                  ? 'No students match your search.'
                  : archived
                    ? 'No archived students.'
                    : 'No students yet.'}
              </Text>
            )}
            <View className="gap-1.5">
              {matching.slice(0, shown).map((row, index) => {
                const hue = [palette.accent, '#6BC2D1', '#E9A8D0', '#EACA78'][index % 4];
                return (
                  <Pressable
                    key={row.id}
                    accessibilityRole="button"
                    accessibilityLabel={'Open ' + row.fullName}
                    onPress={() => setSelectedId(row.id)}
                    className="min-h-[64px] flex-row items-center gap-3 rounded-xl px-3 py-2.5"
                    style={({ pressed }) => ({
                      backgroundColor: pressed ? palette.accent + '25' : palette.surface,
                    })}
                  >
                    <Avatar name={row.fullName} color={hue} />
                    <View className="min-w-0 flex-1 gap-1">
                      <Text className="font-bold" style={{ color: palette.text }}>
                        {row.fullName}
                      </Text>
                      <Text className="text-xs" style={{ color: palette.secondary }}>
                        {[row.grade, row.institution].filter(Boolean).join(' · ') || row.status}
                      </Text>
                    </View>
                    <Icon name="chevron" size={16} color={palette.secondary} />
                  </Pressable>
                );
              })}
              {matching.length > shown && (
                <Choice
                  title="Show more students"
                  onPress={() => setShown((count) => count + 40)}
                />
              )}
            </View>
          </>
        ))}
      {form && (
        <View className="gap-3">
          {fields.map(({ name, label }) =>
            name === 'enrollmentDate' ? (
              <DateField
                key={name}
                label={label}
                value={form.draft.enrollmentDate}
                disabled={busy}
                optional
                change={(enrollmentDate) =>
                  setForm(
                    (previous) =>
                      previous && { ...previous, draft: { ...previous.draft, enrollmentDate } },
                  )
                }
              />
            ) : (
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
                  autoCapitalize={name === 'fullName' ? 'words' : 'sentences'}
                  onChangeText={(value) =>
                    setForm(
                      (previous) =>
                        previous && { ...previous, draft: { ...previous.draft, [name]: value } },
                    )
                  }
                />
              </View>
            ),
          )}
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

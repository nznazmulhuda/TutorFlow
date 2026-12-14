import { createWallClock, studentCreate, type StudentCreate } from '@tutorflow/validation';
import { useCallback, useEffect, useState } from 'react';
import { useFocusEffect, useLocalSearchParams } from 'expo-router';
import { Linking, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { useRouter } from 'expo-router';
import type { LocalSchedule } from '../../src/scheduling/store';
import { ActionTile, Avatar, Group, NavRow, Segmented } from '../../src/ui/kit';
import { formatClock } from '../../src/ui/time-input';
import { DateField, readableDate } from '../../src/ui/date-field';
import { useStudentSync } from '../../src/sync/use-student-sync';
import { Choice, Field, taka } from '../../src/billing/controls';
import { Icon } from '../../src/workspace/icon';
import { MainButton } from '../../src/auth/auth-controls';
import { GuardianPanel } from '../../src/students/guardian-panel';
import {
  openStudentStore,
  type Enrollment,
  type LocalGuardian,
  type LocalStudent,
} from '../../src/students/store';
import type { LocalBatch } from '../../src/batches/store';
import {
  emptyTerms,
  TermsFields,
  termsFromDraft,
  weekdayNames,
} from '../../src/batches/terms-fields';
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
/** How a new student studies: in a batch, or alone on their own terms. */
const emptyStudy = {
  mode: 'single' as 'single' | 'batch',
  batchId: '',
  startsOn: '',
  endsOn: '',
  subject: '',
  terms: emptyTerms,
};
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
  const { tutorId, getIdToken, profile } = useWorkspace();
  const { palette } = useAppearance();
  const router = useRouter();
  const [shown, setShown] = useState(40);
  const [store, setStore] = useState<Store>();
  const [rows, setRows] = useState<LocalStudent[]>([]);
  const [form, setForm] = useState<{ id?: string; draft: Draft }>();
  const [study, setStudy] = useState(emptyStudy);
  const [batches, setBatches] = useState<LocalBatch[]>([]);
  const { batch: requestedBatch } = useLocalSearchParams<{ batch?: string }>();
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
  const [tab, setTab] = useState<'overview' | 'schedule' | 'payments'>('overview');
  const [more, setMore] = useState(false);
  const [undo, setUndo] = useState<{ id: string; name: string }>();
  const [related, setRelated] = useState<{
    id: string;
    guardians: LocalGuardian[];
    classes: LocalSchedule[];
    owedMinor: number | null;
  }>();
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

  // Reloaded on focus, so a class or payment added elsewhere shows on return.
  useFocusEffect(
    useCallback(() => {
      if (!store || !selectedId || guardianStudent) return;
      let active = true;
      const today = createWallClock(profile.timezone).dateAt(Date.now());
      void Promise.all([
        store.listGuardians(selectedId),
        store.listSchedules(selectedId),
        store.readOutstandingBalances(today).then(
          (rows) => rows.find((row) => row.studentId === selectedId)?.totalMinor ?? 0,
          () => null,
        ),
      ]).then(
        ([guardians, classes, owedMinor]) => {
          if (active) setRelated({ id: selectedId, guardians, classes, owedMinor });
        },
        () => {},
      );
      return () => {
        active = false;
      };
    }, [store, selectedId, guardianStudent, profile.timezone]),
  );
  const info = related && related.id === selected?.id ? related : undefined;
  const [subjectCount, setSubjectCount] = useState<Map<string, number>>(new Map());
  useFocusEffect(
    useCallback(() => {
      if (!store) return;
      let active = true;
      void store.listSchedules().then(
        (rules) => {
          const titles = new Map<string, Set<string>>();
          for (const rule of rules)
            titles.set(rule.studentId, (titles.get(rule.studentId) ?? new Set()).add(rule.title));
          if (active) setSubjectCount(new Map([...titles].map(([id, names]) => [id, names.size])));
        },
        () => {},
      );
      return () => {
        active = false;
      };
    }, [store]),
  );

  function openStudent(id: string) {
    setTab('overview');
    setUndo(undefined);
    setError(undefined);
    setSelectedId(id);
  }
  // "New student in this batch" opens the form with that batch already chosen.
  useEffect(() => {
    if (!requestedBatch || !store) return;
    setSelectedId('');
    setGuardianStudent(undefined);
    setError(undefined);
    setStudy({
      ...emptyStudy,
      mode: 'batch',
      batchId: requestedBatch,
      startsOn: createWallClock(profile.timezone).dateAt(Date.now()),
    });
    setForm({ draft: { ...empty } });
    void store.listBatches().then(setBatches, () => setBatches([]));
    router.setParams({ batch: '' });
  }, [requestedBatch, store, router, profile.timezone]);

  function openForm(next: { id?: string; draft: Draft }) {
    setError(undefined);
    if (!next.id) {
      setStudy({ ...emptyStudy, startsOn: createWallClock(profile.timezone).dateAt(Date.now()) });
      void store?.listBatches().then(setBatches, () => setBatches([]));
    }
    setUndo(undefined);
    // Optional fields stay folded away until there is something in them.
    setMore(
      (['institution', 'address', 'enrollmentDate', 'notes'] as const).some(
        (key) => next.draft[key],
      ),
    );
    setForm(next);
  }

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
      if (form.id) {
        await database.update(form.id, input);
        setForm(undefined);
        return;
      }
      if (study.mode === 'batch' && !study.batchId) throw new Error('Choose a batch.');
      const choice: Enrollment =
        study.mode === 'batch'
          ? { batchId: study.batchId, joinedOn: study.startsOn }
          : {
              terms: termsFromDraft(study.terms),
              title: study.subject.trim() || 'Tuition',
              startsOn: study.startsOn,
              endsOn: study.endsOn || null,
            };
      // Fails before the student is saved, so a clash never leaves a half-made record.
      await database.prepareEnrollment('new-student', choice, profile.timezone);
      const id = await database.create(input);
      setForm(undefined);
      await database.enroll(id, choice, profile.timezone);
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
      title={form ? (form.id ? 'Edit student' : 'New student') : selected ? undefined : 'Students'}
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
      headerRight={
        !form && !guardianStudent && selected && selected.status !== 'archived' ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={'Edit ' + selected.fullName}
            disabled={busy || !!storageIssue}
            onPress={() => openForm({ id: selected.id, draft: editDraft(selected) })}
            className="h-11 w-11 items-center justify-center"
          >
            <Icon name="edit" color={palette.text} size={20} />
          </Pressable>
        ) : undefined
      }
      footer={
        form ? (
          <>
            {error && (
              <Text accessibilityRole="alert" style={{ color: palette.danger }}>
                {error}
              </Text>
            )}
            <MainButton
              label={busy ? 'Saving…' : 'Save student'}
              disabled={busy || !!storageIssue}
              onPress={save}
            />
          </>
        ) : undefined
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
            onPress={() => openForm({ draft: { ...empty } })}
            className="h-14 w-14 items-center justify-center rounded-full active:opacity-75"
            style={{ backgroundColor: palette.accent }}
          >
            <Icon name="plus" color={palette.background} size={25} />
          </Pressable>
        )
      }
    >
      {!form && !selected && (syncStatus === 'syncing' || syncStatus === 'error') && (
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
            <View className="items-center gap-2 pb-1">
              <Avatar name={selected.fullName} size={76} />
              <Text
                accessibilityRole="header"
                className="text-center text-2xl font-bold"
                style={{ color: palette.text }}
              >
                {selected.fullName}
              </Text>
              {!!selected.grade && (
                <Text style={{ color: palette.secondary }}>{selected.grade}</Text>
              )}
            </View>
            <View className="flex-row gap-2">
              {(['Call', 'Message'] as const).map((action) => {
                const phone = selected.phone ?? info?.guardians.find((item) => item.phone)?.phone;
                return (
                  <ActionTile
                    key={action}
                    icon={action === 'Call' ? 'phone' : 'message'}
                    title={action}
                    label={action + ' ' + selected.fullName}
                    disabled={!phone}
                    onPress={() =>
                      void Linking.openURL(
                        (action === 'Call' ? 'tel:' : 'sms:') + phone!.replace(/[^\d+]/g, ''),
                      ).catch(() => setError('This device cannot open that action.'))
                    }
                  />
                );
              })}
              <ActionTile
                icon="students"
                title="Guardians"
                label={'Guardians for ' + selected.fullName}
                disabled={busy}
                onPress={() => {
                  setError(undefined);
                  setGuardianStudent(selected);
                }}
              />
            </View>
            <Segmented
              value={tab}
              onChange={setTab}
              options={[
                { value: 'overview', label: 'Overview' },
                { value: 'schedule', label: 'Schedule' },
                { value: 'payments', label: 'Payments' },
              ]}
            />
            {tab === 'overview' && (
              <>
                <Group>
                  {[
                    ['Guardian', info?.guardians.map((item) => item.fullName).join(', ')],
                    ['Phone', selected.phone],
                    ['Subjects', [...new Set(info?.classes.map((rule) => rule.title))].join(', ')],
                    [
                      'Monthly fee',
                      selected.monthlyFeeMinor === null ? null : taka(selected.monthlyFeeMinor),
                    ],
                    ['Institution', selected.institution],
                    ['Address', selected.address],
                    [
                      'Start date',
                      selected.enrollmentDate ? readableDate(selected.enrollmentDate) : null,
                    ],
                    ['Notes', selected.notes],
                  ]
                    .filter(
                      ([label, value]) => value || label === 'Phone' || label === 'Monthly fee',
                    )
                    .map(([label, value], i) => (
                      <View
                        key={label}
                        className="flex-row justify-between gap-3 px-4 py-3"
                        style={{ borderTopWidth: i ? 1 : 0, borderTopColor: palette.border }}
                      >
                        <Text style={{ color: palette.secondary }}>{label}</Text>
                        <Text
                          selectable
                          className="max-w-[67%] text-right font-medium"
                          style={{ color: palette.text }}
                        >
                          {value || '—'}
                        </Text>
                      </View>
                    ))}
                </Group>
                <Group>
                  {(['homework', 'progress'] as const).map((screen) => (
                    <NavRow
                      key={screen}
                      icon={screen === 'homework' ? 'check' : 'chart'}
                      title={screen === 'homework' ? 'Homework' : 'Progress'}
                      label={screen + ' for ' + selected.fullName}
                      onPress={() =>
                        router.navigate({
                          pathname: `/workspace/${screen}`,
                          params: { student: selected.id },
                        })
                      }
                    />
                  ))}
                </Group>
                {selected.status !== 'archived' && (
                  <View className="gap-2">
                    <Text className="text-xs font-semibold" style={{ color: palette.secondary }}>
                      Student status
                    </Text>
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
                        Home and reminders skip this student’s upcoming classes. Billing is not
                        changed. Check this student in Payments.
                      </Text>
                    )}
                  </View>
                )}
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={
                    (selected.status === 'archived' ? 'Restore ' : 'Archive ') + selected.fullName
                  }
                  disabled={busy || !!storageIssue}
                  className="min-h-11 justify-center self-start"
                  onPress={() =>
                    void run(async (database) => {
                      const archive = selected.status !== 'archived';
                      await database.setArchived(selected.id, archive);
                      setUndo(archive ? { id: selected.id, name: selected.fullName } : undefined);
                      setSelectedId('');
                    })
                  }
                >
                  <Text style={{ color: palette.secondary }}>
                    {selected.status === 'archived' ? 'Restore student' : 'Archive student'}
                  </Text>
                </Pressable>
              </>
            )}
            {tab === 'schedule' && (
              <>
                {info?.classes.length ? (
                  <Group>
                    {info.classes.map((rule) => (
                      <NavRow
                        key={rule.id}
                        icon="calendar"
                        title={rule.title}
                        detail={
                          (rule.startsOn === rule.endsOn
                            ? readableDate(rule.startsOn)
                            : rule.weekdays.map((day) => weekdayNames[day]).join(', ')) +
                          ' · ' +
                          formatClock(rule.startTime) +
                          ' · ' +
                          rule.durationMinutes +
                          ' min'
                        }
                        onPress={() => router.navigate('/workspace/schedule')}
                      />
                    ))}
                  </Group>
                ) : (
                  <Text style={{ color: palette.secondary }}>
                    {info ? 'No weekly class yet.' : 'Loading classes…'}
                  </Text>
                )}
                {selected.status === 'active' && (
                  <>
                    <MainButton
                      label="Add weekly class"
                      onPress={() =>
                        router.navigate({
                          pathname: '/workspace/schedule',
                          params: { compose: '1', student: selected.id },
                        })
                      }
                    />
                    <Choice
                      title="Add one class"
                      onPress={() =>
                        router.navigate({
                          pathname: '/workspace/schedule',
                          params: { compose: 'once', student: selected.id },
                        })
                      }
                    />
                  </>
                )}
              </>
            )}
            {tab === 'payments' && (
              <>
                <View
                  className="items-center gap-1 rounded-2xl p-5"
                  style={{ backgroundColor: palette.surface }}
                >
                  <Text
                    className="text-3xl font-bold tracking-tight"
                    style={{ color: palette.text }}
                  >
                    {info?.owedMinor == null ? '—' : taka(info.owedMinor)}
                  </Text>
                  <Text className="text-xs" style={{ color: palette.secondary }}>
                    Outstanding on issued invoices
                  </Text>
                </View>
                <MainButton
                  label="Open payment details"
                  onPress={() =>
                    router.navigate({
                      pathname: '/workspace/payments',
                      params: { student: selected.id },
                    })
                  }
                />
              </>
            )}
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
            {undo && (
              <View
                className="flex-row items-center justify-between rounded-xl px-4 py-1"
                style={{ backgroundColor: palette.surface }}
              >
                <Text className="min-w-0 flex-1" style={{ color: palette.text }}>
                  {undo.name} archived.
                </Text>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Undo archive"
                  onPress={() =>
                    void run(async (database) => {
                      await database.setArchived(undo.id, false);
                      setUndo(undefined);
                    })
                  }
                  className="min-h-11 justify-center pl-3"
                >
                  <Text className="font-bold" style={{ color: palette.accent }}>
                    Undo
                  </Text>
                </Pressable>
              </View>
            )}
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
              {matching.slice(0, shown).map((row) => {
                return (
                  <Pressable
                    key={row.id}
                    accessibilityRole="button"
                    accessibilityLabel={'Open ' + row.fullName}
                    onPress={() => openStudent(row.id)}
                    className="min-h-[64px] flex-row items-center gap-3 rounded-xl px-3 py-2.5 active:opacity-75"
                    style={{ backgroundColor: palette.surface }}
                  >
                    <Avatar name={row.fullName} />
                    <View className="min-w-0 flex-1 gap-1">
                      <Text className="font-bold" style={{ color: palette.text }}>
                        {row.fullName}
                      </Text>
                      <Text className="text-xs" style={{ color: palette.secondary }}>
                        {[
                          row.grade,
                          subjectCount.get(row.id)
                            ? subjectCount.get(row.id) +
                              (subjectCount.get(row.id) === 1 ? ' subject' : ' subjects')
                            : row.institution,
                        ]
                          .filter(Boolean)
                          .join(' · ') || row.status[0]!.toUpperCase() + row.status.slice(1)}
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
          {(
            [
              { name: 'fullName', label: 'Full name' },
              { name: 'phone', label: 'Phone' },
              { name: 'grade', label: 'Class or grade' },
              // A new student's fee and start date come from the tuition section below.
              ...(form.id ? [{ name: 'fee', label: 'Monthly fee (BDT)' }] : []),
              ...(more
                ? fields.filter(
                    (field) =>
                      ['institution', 'address', 'notes'].includes(field.name) ||
                      (!!form.id && field.name === 'enrollmentDate'),
                  )
                : []),
            ] as ReadonlyArray<{ name: keyof Draft; label: string }>
          ).map(({ name, label }) =>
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
              <View key={name} className="gap-1.5">
                <Text style={{ color: palette.secondary }} className="text-sm font-semibold">
                  {label}
                </Text>
                <TextInput
                  accessibilityLabel={label}
                  style={inputStyle}
                  className={inputClass}
                  value={form.draft[name]}
                  editable={!busy}
                  multiline={name === 'notes' || name === 'address'}
                  keyboardType={
                    name === 'phone' ? 'phone-pad' : name === 'fee' ? 'decimal-pad' : 'default'
                  }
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
          {!more && (
            <Pressable
              accessibilityRole="button"
              onPress={() => setMore(true)}
              className="min-h-11 justify-center self-start"
            >
              <Text className="font-semibold" style={{ color: palette.accent }}>
                + More details (school, address, notes)
              </Text>
            </Pressable>
          )}
          {!form.id && (
            <View className="gap-3">
              <Text className="text-lg font-bold" style={{ color: palette.text }}>
                Tuition
              </Text>
              <Segmented
                value={study.mode}
                onChange={(mode) => setStudy((previous) => ({ ...previous, mode }))}
                options={[
                  { value: 'single', label: 'Single' },
                  { value: 'batch', label: 'Batch' },
                ]}
              />
              {study.mode === 'batch' && (
                <>
                  {batches.length ? (
                    <View className="flex-row flex-wrap gap-2">
                      {batches.map((batch) => (
                        <Choice
                          key={batch.id}
                          title={batch.name}
                          selected={study.batchId === batch.id}
                          disabled={busy}
                          onPress={() =>
                            setStudy((previous) => ({ ...previous, batchId: batch.id }))
                          }
                        />
                      ))}
                    </View>
                  ) : (
                    <>
                      <Text style={{ color: palette.secondary }}>No batches yet.</Text>
                      <Choice
                        title="Create a batch"
                        onPress={() => router.navigate('/workspace/batches')}
                      />
                    </>
                  )}
                  <Text className="text-xs" style={{ color: palette.secondary }}>
                    Fee, payment type and class time come from the batch.
                  </Text>
                </>
              )}
              <DateField
                label={study.mode === 'batch' ? 'Joining date' : 'First date'}
                value={study.startsOn}
                disabled={busy}
                change={(startsOn) => setStudy((previous) => ({ ...previous, startsOn }))}
              />
              {study.mode === 'single' && (
                <>
                  <DateField
                    label="Last date (optional)"
                    value={study.endsOn}
                    optional
                    disabled={busy}
                    change={(endsOn) => setStudy((previous) => ({ ...previous, endsOn }))}
                  />
                  <Field
                    label="Subject (optional)"
                    value={study.subject}
                    disabled={busy}
                    change={(subject) => setStudy((previous) => ({ ...previous, subject }))}
                  />
                  <TermsFields
                    value={study.terms}
                    disabled={busy}
                    change={(terms) => setStudy((previous) => ({ ...previous, terms }))}
                  />
                </>
              )}
            </View>
          )}
        </View>
      )}
      {error && !form && (
        <Text accessibilityRole="alert" style={{ color: palette.danger }}>
          {error}
        </Text>
      )}
    </WorkspacePage>
  );
}

import { confirmLocalSave } from '../../src/device/save-feedback';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { Fragment, useCallback, useEffect, useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';
import {
  addCalendarDays,
  createWallClock,
  weeklyOccurrences,
  weeklyScheduleInput,
  type ClassOccurrence,
  type ClassSnapshot,
} from '@tutorflow/validation';
import { MainButton } from '../../src/auth/auth-controls';
import { Avatar, Group, NavRow, Segmented } from '../../src/ui/kit';
import { AttendancePanel, outcomeLabels } from '../../src/scheduling/attendance-panel';
import { MovePanel } from '../../src/scheduling/move-panel';
import type { LocalReplacement, LocalSchedule } from '../../src/scheduling/store';
import { openStudentStore, type LocalStudent } from '../../src/students/store';
import { useRemoteRevision } from '../../src/sync/use-remote-revision';
import { useWorkspace } from '../../src/workspace/access';
import { DateField, readableDate } from '../../src/ui/date-field';
import { TimeField } from '../../src/ui/time-field';
import { formatClock } from '../../src/ui/time-input';
import { useAppearance } from '../../src/workspace/appearance';
import { MonthCalendar } from '../../src/scheduling/month-calendar';
import { Icon } from '../../src/workspace/icon';
import { WorkspacePage } from '../../src/workspace/page';

const weekdays = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const fields = [
  ['title', 'Class title', 'Mathematics'],
  ['startsOn', 'First date', ''],
  ['endsOn', 'Last date (optional)', ''],
  ['startTime', 'Start time', ''],
  ['durationMinutes', 'Class duration (minutes)', '60'],
  ['travelBufferMinutes', 'Travel buffer (minutes)', '0'],
] as const;

function initialDraft(today: string) {
  return {
    title: '',
    startsOn: today,
    endsOn: '',
    startTime: '',
    durationMinutes: '60',
    travelBufferMinutes: '0',
  };
}

export default function ScheduleScreen() {
  const { tutorId, profile } = useWorkspace();
  const { palette } = useAppearance();
  const router = useRouter();
  const {
    compose,
    session: requestedSession,
    student: requestedStudent,
    day: requestedDay,
  } = useLocalSearchParams<{
    compose?: string;
    session?: string;
    student?: string;
    /** The date to open, alone or with the session taught on it. */
    day?: string;
  }>();
  const timezone = profile.timezone;
  const today = createWallClock(timezone).dateAt(Date.now());
  const [selected, setSelected] = useState(today);
  const [adding, setAdding] = useState(false);
  const [once, setOnce] = useState(false);
  useEffect(() => {
    if (!requestedSession && !requestedDay) return;
    setAdding(false);
    setAttendanceKey('');
    setMoveKey('');
    setSelected(requestedDay || today);
    setSessionKey(requestedSession ? requestedSession + ':active' : '');
    router.setParams({ session: '', day: '' });
  }, [requestedSession, requestedDay, router, today]);
  useEffect(() => {
    if (compose !== '1' && compose !== 'once') return;
    setOnce(compose === 'once');
    setAdding(true);
    setDraft((prev) => ({
      ...prev,
      startsOn: selected,
      title: compose === 'once' && !prev.title ? 'Tuition' : prev.title,
    }));
    setSessionKey('');
    setAttendanceKey('');
    setMoveKey('');
    if (requestedStudent) setStudentId(requestedStudent);
    router.setParams({ compose: '', student: '' });
  }, [compose, requestedStudent, router, selected]);
  const [moreOptions, setMoreOptions] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [draft, setDraft] = useState(() => initialDraft(today));
  const [days, setDays] = useState<number[]>([]);
  const [studentId, setStudentId] = useState('');
  const [students, setStudents] = useState<LocalStudent[]>([]);
  const [history, setHistory] = useState<ClassSnapshot[]>([]);
  const [attendanceKey, setAttendanceKey] = useState('');
  const [sessionKey, setSessionKey] = useState('');
  const [moveKey, setMoveKey] = useState('');
  const [replacements, setReplacements] = useState<LocalReplacement[]>([]);
  const [schedules, setSchedules] = useState<LocalSchedule[]>([]);
  const remote = useRemoteRevision(tutorId);
  const [loading, setLoading] = useState(true);
  const [historyShown, setHistoryShown] = useState(10);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [problem, setProblem] = useState('');
  const [storageIssue, setStorageIssue] = useState('');

  useFocusEffect(
    useCallback(() => {
      let active = true;
      let release: (() => void) | undefined;
      void openStudentStore(tutorId)
        .then(async (store) => {
          if (!active) return;
          release = store.onStorageIssue((issue) => {
            if (active) setStorageIssue(issue);
          });
          const now = Date.now();
          const center = Date.parse(selected + 'T12:00:00Z');
          const [people, rules, recent, selectedHistory, savedMoves] = await Promise.all([
            store.list(),
            store.listSchedules(),
            store.listAttendance(now - 32 * 86400000, now + 8 * 86400000),
            store.listAttendance(center - 2 * 86400000, center + 2 * 86400000),
            store.listReplacements(),
          ]);
          const savedAttendance = [
            ...new Map(
              [...recent, ...selectedHistory].map((row) => [
                row.scheduleId + ':' + (row.originalLocalDate ?? row.localDate),
                row,
              ]),
            ).values(),
          ].sort((a, b) => b.startsAt - a.startsAt);
          if (active) {
            setStudents(people);
            setSchedules(rules);
            setHistory(savedAttendance);
            setReplacements(savedMoves);
          }
        })
        .catch((error: unknown) => {
          if (active)
            setStorageIssue(error instanceof Error ? error.message : 'Could not load schedules.');
        })
        .finally(() => {
          if (active) setLoading(false);
        });
      return () => {
        active = false;
        release?.();
      };
    }, [tutorId, selected, remote]),
  );

  const activeStudents = students.filter((student) => student.status !== 'archived');
  const onlyStudent = activeStudents.length === 1 ? activeStudents[0]!.id : '';
  useEffect(() => {
    if (adding && onlyStudent) setStudentId(onlyStudent);
  }, [adding, onlyStudent]);
  const names = new Map(students.map((student) => [student.id, student.fullName]));
  const byOccurrence = new Map(
    history.map((row) => [row.scheduleId + ':' + (row.originalLocalDate ?? row.localDate), row]),
  );
  const moved = new Map(
    replacements.map((item) => [item.scheduleId + ':' + item.original.localDate, item]),
  );
  const from = selected;
  const through = selected;
  type AgendaRow = ClassOccurrence & {
    rule: LocalSchedule;
    originalDate: string;
    startTime: string;
    move?: LocalReplacement;
    replacedOriginal?: boolean;
  };
  const next = schedules
    .flatMap((rule): AgendaRow[] => {
      const ordinary = weeklyOccurrences(rule, from, through, rule.timezone).occurrences.map(
        (item) => ({
          ...item,
          rule,
          originalDate: item.localDate,
          startTime: rule.startTime,
          move: moved.get(rule.id + ':' + item.localDate),
          replacedOriginal: moved.has(rule.id + ':' + item.localDate),
        }),
      );
      return [
        ...ordinary,
        ...replacements
          .filter(
            (item) =>
              item.scheduleId === rule.id &&
              item.replacement.localDate >= from &&
              item.replacement.localDate <= through,
          )
          .map((item) => ({
            ...item.replacement,
            rule,
            originalDate: item.original.localDate,
            startTime: item.startTime,
            move: item,
          })),
      ];
    })
    .sort(
      (a, b) =>
        a.startsAt - b.startsAt ||
        (a.rule.batchId ?? '').localeCompare(b.rule.batchId ?? '') ||
        (names.get(a.rule.studentId) ?? '').localeCompare(names.get(b.rule.studentId) ?? ''),
    );
  const batchSize = (row: AgendaRow) =>
    next.filter((item) => item.rule.batchId === row.rule.batchId && item.startsAt === row.startsAt)
      .length;

  /** The students of one batch class who have no saved result yet. */
  const unmarked = (row: AgendaRow) =>
    next.filter(
      (item) =>
        item.rule.batchId === row.rule.batchId &&
        item.startsAt === row.startsAt &&
        !item.replacedOriginal &&
        !byOccurrence.get(item.rule.id + ':' + item.originalDate),
    );

  async function markPresent(rows: AgendaRow[]) {
    setProblem('');
    setSaving(true);
    try {
      const store = await openStudentStore(tutorId);
      for (const row of rows) {
        const saved = await store.recordAttendance(
          row.rule.id,
          row.originalDate,
          {
            status: 'completed',
            actualDurationMinutes: row.rule.durationMinutes,
            topic: '',
            notes: '',
            homework: '',
          },
          row.startsAt,
        );
        setHistory((previous) => [saved, ...previous]);
      }
      confirmLocalSave();
      setMessage(rows.length + ' students marked present.');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Could not save attendance.');
    } finally {
      setSaving(false);
    }
  }

  const session = next.find(
    (row) =>
      row.rule.id + ':' + row.originalDate + (row.replacedOriginal ? ':original' : ':active') ===
      sessionKey,
  );
  const canRecord =
    !!session &&
    !session.replacedOriginal &&
    session.startsAt <= Date.now() &&
    !byOccurrence.get(session.rule.id + ':' + session.originalDate)?.outcome;
  const closeSession = () => {
    setSessionKey('');
    setAttendanceKey('');
    setMoveKey('');
  };

  async function save() {
    setProblem('');
    setMessage('');
    const parsed = weeklyScheduleInput.safeParse({
      ...draft,
      studentId,
      // A one-time class is a routine that starts and ends on its own date.
      weekdays: once ? [new Date(draft.startsOn + 'T00:00:00Z').getUTCDay()] : days,
      endsOn: once ? draft.startsOn : draft.endsOn.trim() || null,
      durationMinutes: Number(draft.durationMinutes),
      travelBufferMinutes: Number(draft.travelBufferMinutes),
    });
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      const field = issue?.path[0];
      const label = fields.find(([name]) => name === field)?.[1];
      setProblem(
        field === 'studentId'
          ? 'Choose a student.'
          : field === 'weekdays'
            ? 'Choose at least one weekday.'
            : label
              ? `Check the ${label.toLowerCase()} field.`
              : 'Check the schedule details.',
      );
      return;
    }
    const candidate = parsed.data;
    const from = candidate.startsOn;
    // Include neighboring calendar days to detect an overlap across midnight.
    const until = addCalendarDays(from, 55);
    const proposed = weeklyOccurrences(candidate, from, until, timezone);
    if (proposed.ambiguousDates.length) {
      setProblem('This start time is ambiguous during a clock change. Choose another time.');
      return;
    }
    if (!proposed.occurrences.length) {
      setProblem('There is no class on the selected weekdays within the date range.');
      return;
    }
    setSaving(true);
    try {
      const store = await openStudentStore(tutorId);
      const created = await store.createSchedule(candidate, timezone);
      setSchedules((previous) => [...previous, created]);
      // Show the first day the class actually falls on.
      setSelected(proposed.occurrences[0]!.localDate);
      setAdding(false);
      setDraft(initialDraft(candidate.startsOn));
      setStudentId('');
      setDays([]);
      setMessage(once ? 'Class saved on this device.' : 'Weekly schedule saved on this device.');
    } catch (error) {
      setProblem(error instanceof Error ? error.message : 'Could not save the schedule.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <WorkspacePage
      title={
        adding
          ? 'New class'
          : session
            ? attendanceKey
              ? 'Attendance'
              : 'Class session'
            : 'Schedule'
      }
      transitionKey={adding ? 'compose' : attendanceKey ? 'attendance' : sessionKey || 'calendar'}
      floating={
        !session &&
        !adding && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Add a weekly class"
            className="h-14 w-14 items-center justify-center rounded-full active:opacity-75"
            style={{ backgroundColor: palette.accent }}
            onPress={() => {
              setMessage('');
              setProblem('');
              setDraft((prev) => ({ ...prev, startsOn: selected }));
              setAdding(true);
            }}
          >
            <Icon name="plus" color={palette.background} size={25} />
          </Pressable>
        )
      }
      footer={
        adding && !!activeStudents.length && !loading ? (
          <>
            {!!problem && (
              <Text accessibilityRole="alert" style={{ color: palette.danger }}>
                {problem}
              </Text>
            )}
            <MainButton
              label={saving ? 'Saving…' : once ? 'Save class' : 'Save weekly class'}
              disabled={saving || !!storageIssue}
              onPress={() => void save()}
            />
          </>
        ) : session && canRecord && !attendanceKey && !moveKey ? (
          <MainButton
            label="Complete class"
            disabled={!!storageIssue}
            onPress={() => setAttendanceKey(session.rule.id + ':' + session.originalDate)}
          />
        ) : undefined
      }
      onBack={
        adding
          ? () => setAdding(false)
          : session
            ? attendanceKey || moveKey
              ? () => {
                  setAttendanceKey('');
                  setMoveKey('');
                }
              : closeSession
            : undefined
      }
      backLabel={
        adding
          ? 'Close new class form'
          : attendanceKey
            ? 'Back to class session'
            : 'Back to schedule'
      }
    >
      {!session && !adding && (
        <MonthCalendar
          selected={selected}
          onChoose={(date) => {
            setSelected(date);
            setAttendanceKey('');
            setMoveKey('');
          }}
        />
      )}
      {!adding && !!message && (
        <Text accessibilityLiveRegion="polite" style={{ color: palette.accent }}>
          {message}
        </Text>
      )}
      {!!storageIssue && (
        <Text accessibilityRole="alert" style={{ color: palette.danger }}>
          {storageIssue}
        </Text>
      )}
      {loading ? (
        <Text style={{ color: palette.secondary }}>Loading schedules…</Text>
      ) : (
        <>
          {!adding && (
            <View className="gap-2">
              {!session && (
                <Text
                  accessibilityRole="header"
                  className="text-lg font-bold"
                  style={{ color: palette.text }}
                >
                  {new Intl.DateTimeFormat('en', {
                    weekday: 'short',
                    month: 'short',
                    day: 'numeric',
                    timeZone: 'UTC',
                  }).format(new Date(selected + 'T12:00:00Z'))}
                </Text>
              )}
              {!next.length && (
                <Text style={{ color: palette.secondary }}>No classes scheduled for this day.</Text>
              )}
              {(session ? [session] : next).map((row, index, shownRows) => {
                const {
                  startsAt,
                  localDate,
                  originalDate,
                  startTime,
                  rule,
                  move,
                  replacedOriginal,
                } = row;
                const before = shownRows[index - 1];
                const newBatch =
                  !!rule.batchId &&
                  (before?.rule.batchId !== rule.batchId || before?.startsAt !== startsAt);
                const key = rule.id + ':' + originalDate;
                const outcome = byOccurrence.get(key)?.outcome;
                const rowKey = key + (replacedOriginal ? ':original' : ':active');
                const name = names.get(rule.studentId) ?? 'Student';
                if (!session)
                  return (
                    <Fragment key={rowKey}>
                      {newBatch && (
                        <Text
                          accessibilityRole="header"
                          className="pt-2 text-sm font-bold"
                          style={{ color: palette.accent }}
                        >
                          {rule.title} · batch of {batchSize(row)}
                        </Text>
                      )}
                      {newBatch && startsAt <= Date.now() && unmarked(row).length > 0 && (
                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel={'Mark all present in ' + rule.title}
                          disabled={saving}
                          onPress={() => void markPresent(unmarked(row))}
                          className="min-h-11 items-center justify-center rounded-lg border"
                          style={{ borderColor: palette.accent }}
                        >
                          <Text className="font-semibold" style={{ color: palette.accent }}>
                            Mark all present
                          </Text>
                        </Pressable>
                      )}
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={'Open class session: ' + rule.title}
                        onPress={() => {
                          setMessage('');
                          setSessionKey(rowKey);
                        }}
                        className="min-h-[64px] flex-row items-center gap-3 rounded-xl px-3 py-2.5 active:opacity-75"
                        style={{ backgroundColor: palette.surface }}
                      >
                        <Text
                          className="w-[70px] text-xs font-bold"
                          style={{ color: palette.text }}
                        >
                          {formatClock(startTime)}
                        </Text>
                        <View className="min-w-0 flex-1 gap-1">
                          <Text className="font-bold" style={{ color: palette.text }}>
                            {name}
                          </Text>
                          <Text className="text-xs" style={{ color: palette.secondary }}>
                            {rule.title} · {rule.durationMinutes} min
                            {replacedOriginal ? ' · Moved' : ''}
                            {outcome ? ' · ' + outcomeLabels[outcome.status] : ''}
                          </Text>
                        </View>
                        {outcome?.status === 'completed' ? (
                          <View
                            className="h-6 w-6 items-center justify-center rounded-full"
                            style={{ backgroundColor: palette.accent + '25' }}
                          >
                            <Icon name="check" color={palette.accent} size={14} />
                          </View>
                        ) : (
                          <Icon name="chevron" color={palette.secondary} size={14} />
                        )}
                      </Pressable>
                    </Fragment>
                  );
                return (
                  <View key={rowKey} className="gap-2.5">
                    <View
                      className="flex-row items-center gap-3 rounded-2xl p-4"
                      style={{ backgroundColor: palette.surface }}
                    >
                      <Avatar name={name} size={44} />
                      <View className="min-w-0 flex-1 gap-0.5">
                        <Text className="font-bold" style={{ color: palette.text }}>
                          {name}
                        </Text>
                        <Text className="text-xs" style={{ color: palette.secondary }}>
                          {rule.title} · {rule.durationMinutes} min
                        </Text>
                      </View>
                    </View>
                    <Group>
                      <NavRow
                        icon="calendar"
                        title={readableDate(localDate)}
                        detail={formatClock(startTime)}
                      />
                    </Group>
                    {move && !replacedOriginal && (
                      <Text style={{ color: palette.secondary }}>
                        {move.kind === 'makeup' ? 'Makeup' : 'Rescheduled'} · originally{' '}
                        {readableDate(originalDate)}
                      </Text>
                    )}
                    {replacedOriginal && move ? (
                      <Text style={{ color: palette.secondary }}>
                        Moved to {readableDate(move.replacement.localDate)} at{' '}
                        {formatClock(move.startTime)}
                      </Text>
                    ) : outcome ? (
                      <Text className="font-bold" style={{ color: palette.accent }}>
                        {outcomeLabels[outcome.status]}
                      </Text>
                    ) : attendanceKey === key ? (
                      <AttendancePanel
                        key={key}
                        startsAt={startsAt}
                        plannedMinutes={rule.durationMinutes}
                        countAbsent={rule.countAbsent ?? true}
                        onClose={() => setAttendanceKey('')}
                        onSave={async (values) => {
                          const store = await openStudentStore(tutorId);
                          const saved = await store.recordAttendance(
                            rule.id,
                            originalDate,
                            values,
                            startsAt,
                          );
                          confirmLocalSave();
                          setHistory((previous) =>
                            [saved, ...previous].sort((a, b) => b.startsAt - a.startsAt),
                          );
                        }}
                      />
                    ) : moveKey === key ? (
                      <MovePanel
                        key={key}
                        defaultDate={localDate < today ? today : localDate}
                        timezone={rule.timezone}
                        onClose={() => setMoveKey('')}
                        onSave={async (values) => {
                          const store = await openStudentStore(tutorId);
                          const saved = await store.moveSchedule(rule.id, originalDate, values);
                          confirmLocalSave();
                          setReplacements((previous) => [...previous, saved]);
                          setSessionKey(key + ':original');
                        }}
                      />
                    ) : null}
                    {!attendanceKey && !moveKey && (
                      <Group>
                        {!outcome && !replacedOriginal && (
                          <NavRow
                            icon="check"
                            title="Attendance"
                            detail={
                              startsAt <= Date.now()
                                ? 'Mark present, absent or cancelled'
                                : 'Cancel before the class starts'
                            }
                            label={'Record class result for ' + rule.title + ' on ' + localDate}
                            onPress={
                              storageIssue
                                ? undefined
                                : () => {
                                    setMoveKey('');
                                    setAttendanceKey(key);
                                  }
                            }
                          />
                        )}
                        <NavRow
                          icon="cap"
                          title="Homework"
                          detail="Assign or view homework"
                          onPress={() =>
                            router.navigate({
                              pathname: '/workspace/homework',
                              params: { student: rule.studentId },
                            })
                          }
                        />
                        {!outcome && !replacedOriginal && !move && (
                          <NavRow
                            icon="calendar"
                            title={startsAt <= Date.now() ? 'Schedule makeup' : 'Reschedule'}
                            detail="Change date or time"
                            label={'Move ' + rule.title + ' on ' + localDate}
                            onPress={
                              storageIssue
                                ? undefined
                                : () => {
                                    setAttendanceKey('');
                                    setMoveKey(key);
                                  }
                            }
                          />
                        )}
                      </Group>
                    )}
                  </View>
                );
              })}
            </View>
          )}

          {!session && (
            <>
              {adding && (
                <View
                  className="gap-4 rounded-2xl border p-4"
                  style={{ backgroundColor: palette.surface, borderColor: palette.border }}
                >
                  {!activeStudents.length ? (
                    <Text style={{ color: palette.secondary }}>
                      Add an active student before creating a schedule.
                    </Text>
                  ) : (
                    <>
                      <View
                        className="flex-row flex-wrap gap-2"
                        accessibilityLabel="Choose a student"
                      >
                        {activeStudents.map((student) => (
                          <Pressable
                            key={student.id}
                            className="min-h-11 justify-center rounded-lg border px-3"
                            accessibilityRole="button"
                            accessibilityState={{ selected: studentId === student.id }}
                            onPress={() => setStudentId(student.id)}
                            style={{
                              borderColor:
                                studentId === student.id ? palette.accent : palette.border,
                            }}
                          >
                            <Text
                              style={{
                                color: studentId === student.id ? palette.accent : palette.text,
                              }}
                            >
                              {student.fullName}
                            </Text>
                          </Pressable>
                        ))}
                      </View>
                      <Segmented
                        value={once ? 'once' : 'weekly'}
                        onChange={(value) => setOnce(value === 'once')}
                        options={[
                          { value: 'weekly', label: 'Every week' },
                          { value: 'once', label: 'One time' },
                        ]}
                      />
                      <View className="flex-row gap-1" style={{ display: once ? 'none' : 'flex' }}>
                        {weekdays.map((day, index) => (
                          <Pressable
                            key={day}
                            className="min-h-12 flex-1 items-center justify-center rounded-lg border"
                            accessibilityRole="checkbox"
                            accessibilityState={{ checked: days.includes(index) }}
                            onPress={() =>
                              setDays((previous) =>
                                previous.includes(index)
                                  ? previous.filter((item) => item !== index)
                                  : [...previous, index],
                              )
                            }
                            style={{
                              borderColor: days.includes(index) ? palette.accent : palette.border,
                            }}
                          >
                            <Text
                              style={{
                                color: days.includes(index) ? palette.accent : palette.text,
                              }}
                            >
                              {day}
                            </Text>
                          </Pressable>
                        ))}
                      </View>
                      {fields
                        .filter(
                          ([key]) =>
                            (moreOptions || (key !== 'endsOn' && key !== 'travelBufferMinutes')) &&
                            !(once && key === 'endsOn'),
                        )
                        .map(([key, label, placeholder]) =>
                          key === 'startsOn' || key === 'endsOn' ? (
                            <DateField
                              key={key}
                              label={once && key === 'startsOn' ? 'Date' : label}
                              value={draft[key]}
                              optional={key === 'endsOn'}
                              change={(value) =>
                                setDraft((previous) => ({ ...previous, [key]: value }))
                              }
                            />
                          ) : key === 'startTime' ? (
                            <TimeField
                              key={key}
                              label={label}
                              value={draft.startTime}
                              change={(startTime) =>
                                setDraft((previous) => ({ ...previous, startTime }))
                              }
                            />
                          ) : (
                            <View className="gap-1" key={key}>
                              <Text style={{ color: palette.text }}>{label}</Text>
                              <TextInput
                                accessibilityLabel={label}
                                value={draft[key]}
                                onChangeText={(value) =>
                                  setDraft((previous) => ({
                                    ...previous,
                                    [key]: value,
                                  }))
                                }
                                keyboardType={key === 'title' ? 'default' : 'number-pad'}
                                placeholder={placeholder}
                                placeholderTextColor={palette.secondary}
                                className="min-h-12 rounded-lg border px-3"
                                style={{ color: palette.text, borderColor: palette.border }}
                              />
                            </View>
                          ),
                        )}
                      {!moreOptions && (
                        <Pressable
                          accessibilityRole="button"
                          onPress={() => setMoreOptions(true)}
                          className="min-h-11 justify-center self-start"
                        >
                          <Text className="font-semibold" style={{ color: palette.accent }}>
                            + More options (last date, travel time)
                          </Text>
                        </Pressable>
                      )}
                      {!!message && (
                        <Text accessibilityLiveRegion="polite" style={{ color: palette.accent }}>
                          {message}
                        </Text>
                      )}
                    </>
                  )}
                </View>
              )}

              {!adding && !showHistory && (
                <Group>
                  <NavRow
                    icon="chart"
                    title="Recent class history"
                    value={history.length ? String(history.length) : undefined}
                    onPress={() => setShowHistory(true)}
                  />
                </Group>
              )}
              {!adding && showHistory && (
                <View
                  className="gap-3 rounded-2xl border p-4"
                  style={{ backgroundColor: palette.surface, borderColor: palette.border }}
                >
                  <Text
                    accessibilityRole="header"
                    className="text-xl font-semibold"
                    style={{ color: palette.text }}
                  >
                    Recent class history
                  </Text>
                  {!history.length && (
                    <Text style={{ color: palette.secondary }}>
                      Saved class results appear here.
                    </Text>
                  )}
                  {history.slice(0, historyShown).map((row) => (
                    <View
                      key={row.scheduleId + ':' + (row.originalLocalDate ?? row.localDate)}
                      className="gap-1 border-t py-2"
                      style={{ borderColor: palette.border }}
                    >
                      <Text className="font-semibold" style={{ color: palette.text }}>
                        {row.title} · {row.studentName}
                      </Text>
                      <Text style={{ color: palette.secondary }}>
                        {readableDate(row.localDate)} · {outcomeLabels[row.outcome.status]}
                      </Text>
                      {row.originalLocalDate && (
                        <Text style={{ color: palette.secondary }}>
                          Originally scheduled for {readableDate(row.originalLocalDate)}
                        </Text>
                      )}
                      {row.outcome.status === 'completed' && (
                        <>
                          <Text style={{ color: palette.secondary }}>
                            {row.outcome.actualDurationMinutes} min taught
                          </Text>
                          {!!row.outcome.topic && (
                            <Text style={{ color: palette.secondary }}>
                              Topic: {row.outcome.topic}
                            </Text>
                          )}
                          {!!row.outcome.homework && (
                            <Text style={{ color: palette.secondary }}>
                              Homework: {row.outcome.homework}
                            </Text>
                          )}
                        </>
                      )}
                      {!!row.outcome.notes && (
                        <Text style={{ color: palette.secondary }}>Notes: {row.outcome.notes}</Text>
                      )}
                    </View>
                  ))}
                  {history.length > historyShown && (
                    <Pressable
                      accessibilityRole="button"
                      className="min-h-11 justify-center"
                      onPress={() => setHistoryShown((count) => count + 20)}
                    >
                      <Text style={{ color: palette.accent }}>Show older results</Text>
                    </Pressable>
                  )}
                </View>
              )}
            </>
          )}
        </>
      )}
    </WorkspacePage>
  );
}

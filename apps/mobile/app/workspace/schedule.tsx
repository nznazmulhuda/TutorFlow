import { confirmLocalSave } from '../../src/device/save-feedback';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';
import {
  addCalendarDays,
  createWallClock,
  occurrencesConflict,
  weeklyOccurrences,
  weeklyScheduleInput,
  type ClassOccurrence,
  type ClassSnapshot,
} from '@tutorflow/validation';
import { MainButton } from '../../src/auth/auth-controls';
import { AttendancePanel, outcomeLabels } from '../../src/scheduling/attendance-panel';
import { MovePanel } from '../../src/scheduling/move-panel';
import type { LocalReplacement, LocalSchedule } from '../../src/scheduling/store';
import { openStudentStore, type LocalStudent } from '../../src/students/store';
import { useWorkspace } from '../../src/workspace/access';
import { DateField, readableDate } from '../../src/ui/date-field';
import { formatClock, formatTimeInput } from '../../src/ui/time-input';
import { useAppearance } from '../../src/workspace/appearance';
import { MonthCalendar } from '../../src/scheduling/month-calendar';
import { Icon } from '../../src/workspace/icon';
import { WorkspacePage } from '../../src/workspace/page';

const weekdays = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const fields = [
  ['title', 'Class title', 'Mathematics'],
  ['startsOn', 'First date', ''],
  ['endsOn', 'Last date (optional)', ''],
  ['startTime', 'Start time (24-hour)', '16:00'],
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
  const { compose, session: requestedSession } = useLocalSearchParams<{
    compose?: string;
    session?: string;
  }>();
  const timezone = profile.timezone;
  const today = createWallClock(timezone).dateAt(Date.now());
  const [selected, setSelected] = useState(today);
  const [adding, setAdding] = useState(false);
  useEffect(() => {
    if (!requestedSession) return;
    setAdding(false);
    setAttendanceKey('');
    setMoveKey('');
    setSelected(today);
    setSessionKey(requestedSession + ':active');
    router.setParams({ session: '' });
  }, [requestedSession, router, today]);
  useEffect(() => {
    if (compose !== '1') return;
    setAdding(true);
    setDraft((prev) => ({ ...prev, startsOn: selected }));
    setSessionKey('');
    setAttendanceKey('');
    setMoveKey('');
    router.setParams({ compose: '' });
  }, [compose, router, selected]);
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
    }, [tutorId, selected]),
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
    .sort((a, b) => a.startsAt - b.startsAt);

  const session = next.find(
    (row) =>
      row.rule.id + ':' + row.originalDate + (row.replacedOriginal ? ':original' : ':active') ===
      sessionKey,
  );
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
      weekdays: days,
      endsOn: draft.endsOn.trim() || null,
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
    const conflict = schedules.find((rule) =>
      weeklyOccurrences(
        rule,
        addCalendarDays(from, -2),
        addCalendarDays(until, 2),
        rule.timezone,
      ).occurrences.some((existing) => {
        const id = rule.id + ':' + existing.localDate;
        return (
          !moved.has(id) &&
          byOccurrence.get(id)?.outcome.status !== 'cancelled' &&
          proposed.occurrences.some((occurrence) => occurrencesConflict(existing, occurrence))
        );
      }),
    );
    if (conflict) {
      setProblem(`Overlaps with ${conflict.title}, including travel time.`);
      return;
    }
    setSaving(true);
    try {
      const store = await openStudentStore(tutorId);
      const created = await store.createSchedule(candidate, timezone);
      setSchedules((previous) => [...previous, created]);
      setSelected(candidate.startsOn);
      setAdding(false);
      setDraft(initialDraft(candidate.startsOn));
      setStudentId('');
      setDays([]);
      setMessage('Weekly schedule saved on this device.');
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
            <View
              className="gap-3 rounded-2xl border p-4"
              style={{ backgroundColor: palette.surface, borderColor: palette.border }}
            >
              <Text
                accessibilityRole="header"
                className="text-xl font-semibold"
                style={{ color: palette.text }}
              >
                {new Intl.DateTimeFormat('en', {
                  weekday: 'short',
                  month: 'short',
                  day: 'numeric',
                  timeZone: 'UTC',
                }).format(new Date(selected + 'T12:00:00Z'))}
              </Text>
              {!next.length && (
                <Text style={{ color: palette.secondary }}>No classes scheduled for this day.</Text>
              )}
              {(session ? [session] : next).map(
                ({
                  startsAt,
                  localDate,
                  originalDate,
                  startTime,
                  rule,
                  move,
                  replacedOriginal,
                }) => {
                  const key = rule.id + ':' + originalDate;
                  const outcome = byOccurrence.get(key)?.outcome;
                  const rowKey = key + (replacedOriginal ? ':original' : ':active');
                  if (!session)
                    return (
                      <Pressable
                        key={rowKey}
                        accessibilityRole="button"
                        accessibilityLabel={'Open class session: ' + rule.title}
                        onPress={() => setSessionKey(rowKey)}
                        className="min-h-[62px] flex-row items-center gap-2.5 rounded-xl px-2 py-2 active:opacity-75"
                        style={{ backgroundColor: palette.background }}
                      >
                        <Text className="w-16 text-xs font-bold" style={{ color: palette.text }}>
                          {formatClock(startTime)}
                        </Text>
                        <View className="min-w-0 flex-1 gap-1">
                          <Text className="font-bold" style={{ color: palette.text }}>
                            {names.get(rule.studentId) ?? 'Student'}
                          </Text>
                          <Text className="text-xs" style={{ color: palette.secondary }}>
                            {rule.title} · {rule.durationMinutes} min
                          </Text>
                        </View>
                        <Icon
                          name={outcome?.status === 'completed' ? 'check' : 'chevron'}
                          color={palette.accent}
                          size={16}
                        />
                      </Pressable>
                    );
                  return (
                    <View
                      key={key + (replacedOriginal ? ':original' : ':active')}
                      className="gap-1 border-t py-2"
                      style={{ borderColor: palette.border }}
                    >
                      <View
                        className="flex-row items-center gap-3 rounded-xl px-3 py-3"
                        style={{ backgroundColor: palette.background }}
                      >
                        <Icon name="students" color={palette.accent} />
                        <View className="flex-1">
                          <Text className="font-bold" style={{ color: palette.text }}>
                            {names.get(rule.studentId) ?? 'Student'}
                          </Text>
                          <Text className="text-xs" style={{ color: palette.secondary }}>
                            {rule.title} · {rule.durationMinutes} min
                          </Text>
                        </View>
                      </View>
                      <View
                        className="flex-row items-center gap-3 rounded-xl px-3 py-3"
                        style={{ backgroundColor: palette.background }}
                      >
                        <Icon name="calendar" color={palette.accent} />
                        <Text style={{ color: palette.text }}>
                          {readableDate(localDate)} · {formatClock(startTime)}
                        </Text>
                      </View>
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
                        <Text style={{ color: palette.accent }}>
                          {outcomeLabels[outcome.status]}
                        </Text>
                      ) : attendanceKey === key ? (
                        <AttendancePanel
                          key={key}
                          startsAt={startsAt}
                          plannedMinutes={rule.durationMinutes}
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
                          }}
                        />
                      ) : (
                        <View className="gap-2">
                          <Pressable
                            accessibilityRole="button"
                            className="min-h-12 justify-center rounded-xl border px-3"
                            style={{ borderColor: palette.border }}
                            accessibilityLabel={
                              'Record class result for ' + rule.title + ' on ' + localDate
                            }
                            disabled={!!storageIssue}
                            onPress={() => {
                              setMoveKey('');
                              setAttendanceKey(key);
                            }}
                          >
                            <Text style={{ color: palette.accent }}>
                              Attendance · Record class result
                            </Text>
                          </Pressable>
                          {!move && (
                            <Pressable
                              accessibilityRole="button"
                              className="min-h-12 justify-center rounded-xl border px-3"
                              style={{ borderColor: palette.border }}
                              accessibilityLabel={'Move ' + rule.title + ' on ' + localDate}
                              disabled={!!storageIssue}
                              onPress={() => {
                                setAttendanceKey('');
                                setMoveKey(key);
                              }}
                            >
                              <Text style={{ color: palette.accent }}>
                                {startsAt <= Date.now() ? 'Schedule makeup' : 'Reschedule'}
                              </Text>
                            </Pressable>
                          )}
                        </View>
                      )}
                      {!attendanceKey && !moveKey && (
                        <Pressable
                          accessibilityRole="button"
                          onPress={() =>
                            router.navigate({
                              pathname: '/workspace/homework',
                              params: { student: rule.studentId },
                            })
                          }
                          className="min-h-12 flex-row items-center gap-2 rounded-xl px-3"
                          style={{ backgroundColor: palette.background }}
                        >
                          <Icon name="check" color={palette.accent} size={17} />
                          <Text style={{ color: palette.text }} className="flex-1">
                            Homework
                          </Text>
                          <Icon name="chevron" color={palette.secondary} size={16} />
                        </Pressable>
                      )}
                    </View>
                  );
                },
              )}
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
                      <View className="flex-row gap-1">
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
                      {fields.map(([key, label, placeholder]) =>
                        key === 'startsOn' || key === 'endsOn' ? (
                          <DateField
                            key={key}
                            label={label}
                            value={draft[key]}
                            optional={key === 'endsOn'}
                            change={(value) =>
                              setDraft((previous) => ({ ...previous, [key]: value }))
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
                                  [key]: key === 'startTime' ? formatTimeInput(value) : value,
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
                      {!!problem && (
                        <Text accessibilityRole="alert" style={{ color: palette.danger }}>
                          {problem}
                        </Text>
                      )}
                      {!!message && (
                        <Text accessibilityLiveRegion="polite" style={{ color: palette.accent }}>
                          {message}
                        </Text>
                      )}
                      <MainButton
                        label={saving ? 'Saving…' : 'Save weekly class'}
                        disabled={saving || !!storageIssue}
                        onPress={() => void save()}
                      />
                    </>
                  )}
                </View>
              )}

              {!adding && (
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
                        {row.localDate} · {outcomeLabels[row.outcome.status]}
                      </Text>
                      {row.originalLocalDate && (
                        <Text style={{ color: palette.secondary }}>
                          Originally scheduled for {row.originalLocalDate}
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

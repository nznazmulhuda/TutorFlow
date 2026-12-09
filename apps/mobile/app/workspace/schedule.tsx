import { confirmLocalSave } from '../../src/device/save-feedback';
import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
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
import { useAppearance } from '../../src/workspace/appearance';
import { WorkspacePage } from '../../src/workspace/page';

const weekdays = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const fields = [
  ['title', 'Class title', 'Mathematics'],
  ['startsOn', 'First date', 'YYYY-MM-DD'],
  ['endsOn', 'Last date (optional)', 'YYYY-MM-DD'],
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
  const timezone = profile.timezone;
  const today = createWallClock(timezone).dateAt(Date.now());
  const [draft, setDraft] = useState(() => initialDraft(today));
  const [days, setDays] = useState<number[]>([]);
  const [studentId, setStudentId] = useState('');
  const [students, setStudents] = useState<LocalStudent[]>([]);
  const [history, setHistory] = useState<ClassSnapshot[]>([]);
  const [attendanceKey, setAttendanceKey] = useState('');
  const [moveKey, setMoveKey] = useState('');
  const [replacements, setReplacements] = useState<LocalReplacement[]>([]);
  const [schedules, setSchedules] = useState<LocalSchedule[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [problem, setProblem] = useState('');
  const [storageIssue, setStorageIssue] = useState('');

  useFocusEffect(
    useCallback(() => {
      let active = true;
      let release: (() => void) | undefined;
      setLoading(true);
      void openStudentStore(tutorId)
        .then(async (store) => {
          if (!active) return;
          release = store.onStorageIssue((issue) => {
            if (active) setStorageIssue(issue);
          });
          const [people, rules, savedAttendance, savedMoves] = await Promise.all([
            store.list(),
            store.listSchedules(),
            store.listAttendance(Date.now() - 32 * 86_400_000, Date.now() + 8 * 86_400_000),
            store.listReplacements(),
          ]);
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
    }, [tutorId]),
  );

  const activeStudents = students.filter((student) => student.status !== 'archived');
  const names = new Map(students.map((student) => [student.id, student.fullName]));
  const byOccurrence = new Map(
    history.map((row) => [row.scheduleId + ':' + (row.originalLocalDate ?? row.localDate), row]),
  );
  const moved = new Map(
    replacements.map((item) => [item.scheduleId + ':' + item.original.localDate, item]),
  );
  const from = addCalendarDays(today, -6);
  const through = addCalendarDays(today, 6);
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
      setDraft(initialDraft(today));
      setStudentId('');
      setDays([]);
      setMessage('Weekly schedule saved in this browser.');
    } catch (error) {
      setProblem(error instanceof Error ? error.message : 'Could not save the schedule.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <WorkspacePage title="Schedule">
      <Text style={{ color: palette.secondary }}>Weekly classes · {timezone}</Text>
      {!!storageIssue && (
        <Text accessibilityRole="alert" style={{ color: palette.danger }}>
          {storageIssue}
        </Text>
      )}
      {loading ? (
        <Text style={{ color: palette.secondary }}>Loading schedules…</Text>
      ) : (
        <>
          <View
            className="gap-3 rounded-2xl border p-4"
            style={{ backgroundColor: palette.surface, borderColor: palette.border }}
          >
            <Text
              accessibilityRole="header"
              className="text-xl font-semibold"
              style={{ color: palette.text }}
            >
              Classes · last and next six days
            </Text>
            {!next.length && (
              <Text style={{ color: palette.secondary }}>No classes scheduled in this period.</Text>
            )}
            {next.map(
              ({ startsAt, localDate, originalDate, startTime, rule, move, replacedOriginal }) => {
                const key = rule.id + ':' + originalDate;
                const outcome = byOccurrence.get(key)?.outcome;
                return (
                  <View
                    key={key + (replacedOriginal ? ':original' : ':active')}
                    className="gap-1 border-t py-2"
                    style={{ borderColor: palette.border }}
                  >
                    <Text className="font-semibold" style={{ color: palette.text }}>
                      {rule.title} · {names.get(rule.studentId) ?? 'Student'}
                    </Text>
                    <Text style={{ color: palette.secondary }}>
                      {localDate} · {startTime} · {rule.durationMinutes} min · {rule.timezone}
                    </Text>
                    {move && !replacedOriginal && (
                      <Text style={{ color: palette.secondary }}>
                        {move.kind === 'makeup' ? 'Makeup' : 'Rescheduled'} · originally{' '}
                        {originalDate}
                      </Text>
                    )}
                    {replacedOriginal && move ? (
                      <Text style={{ color: palette.secondary }}>
                        Moved to {move.replacement.localDate} at {move.startTime}
                      </Text>
                    ) : outcome ? (
                      <Text style={{ color: palette.accent }}>{outcomeLabels[outcome.status]}</Text>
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
                      <View className="flex-row flex-wrap gap-3">
                        <Pressable
                          accessibilityRole="button"
                          className="min-h-11 justify-center"
                          accessibilityLabel={
                            'Record class result for ' + rule.title + ' on ' + localDate
                          }
                          disabled={!!storageIssue}
                          onPress={() => {
                            setMoveKey('');
                            setAttendanceKey(key);
                          }}
                        >
                          <Text style={{ color: palette.accent }}>Record class result</Text>
                        </Pressable>
                        {!move && (
                          <Pressable
                            accessibilityRole="button"
                            className="min-h-11 justify-center"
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
                  </View>
                );
              },
            )}
          </View>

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
              <Text style={{ color: palette.secondary }}>Saved class results appear here.</Text>
            )}
            {history.map((row) => (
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
                      <Text style={{ color: palette.secondary }}>Topic: {row.outcome.topic}</Text>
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
          </View>

          <View
            className="gap-4 rounded-2xl border p-4"
            style={{ backgroundColor: palette.surface, borderColor: palette.border }}
          >
            <Text
              accessibilityRole="header"
              className="text-xl font-semibold"
              style={{ color: palette.text }}
            >
              Add a weekly class
            </Text>
            {!activeStudents.length ? (
              <Text style={{ color: palette.secondary }}>
                Add an active student before creating a schedule.
              </Text>
            ) : (
              <>
                <View className="flex-row flex-wrap gap-2" accessibilityLabel="Choose a student">
                  {activeStudents.map((student) => (
                    <Pressable
                      key={student.id}
                      className="min-h-11 justify-center rounded-lg border px-3"
                      accessibilityRole="button"
                      accessibilityState={{ selected: studentId === student.id }}
                      onPress={() => setStudentId(student.id)}
                      style={{
                        borderColor: studentId === student.id ? palette.accent : palette.border,
                      }}
                    >
                      <Text
                        style={{ color: studentId === student.id ? palette.accent : palette.text }}
                      >
                        {student.fullName}
                      </Text>
                    </Pressable>
                  ))}
                </View>
                <View className="flex-row flex-wrap gap-2">
                  {weekdays.map((day, index) => (
                    <Pressable
                      key={day}
                      className="min-h-11 justify-center rounded-lg border px-3"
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
                      <Text style={{ color: days.includes(index) ? palette.accent : palette.text }}>
                        {day}
                      </Text>
                    </Pressable>
                  ))}
                </View>
                {fields.map(([key, label, placeholder]) => (
                  <View className="gap-1" key={key}>
                    <Text style={{ color: palette.text }}>{label}</Text>
                    <TextInput
                      accessibilityLabel={label}
                      value={draft[key]}
                      onChangeText={(value) =>
                        setDraft((previous) => ({ ...previous, [key]: value }))
                      }
                      placeholder={placeholder}
                      placeholderTextColor={palette.secondary}
                      className="min-h-11 rounded-lg border px-3"
                      style={{ color: palette.text, borderColor: palette.border }}
                    />
                  </View>
                ))}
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
        </>
      )}
    </WorkspacePage>
  );
}

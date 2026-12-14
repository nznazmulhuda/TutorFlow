import { useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';
import { attendanceOutcomes, type AttendanceInput } from '@tutorflow/validation';
import { MainButton } from '../auth/auth-controls';
import { Icon } from '../workspace/icon';
import { useAppearance } from '../workspace/appearance';
import { Group, ToggleRow } from '../ui/kit';

export const outcomeLabels = {
  completed: 'Completed',
  absent: 'Absent',
  cancelled: 'Cancelled',
} as const;

export function AttendancePanel({
  startsAt,
  plannedMinutes,
  onSave,
  onClose,
  countAbsent,
}: {
  startsAt: number;
  plannedMinutes: number;
  onSave: (outcome: AttendanceInput) => Promise<void>;
  onClose: () => void;
  countAbsent: boolean;
}) {
  const { palette } = useAppearance();
  const started = Date.now() >= startsAt;
  const [status, setStatus] = useState<AttendanceInput['status']>(
    started ? 'completed' : 'cancelled',
  );
  const [minutes, setMinutes] = useState(String(plannedMinutes));
  const [topic, setTopic] = useState('');
  const [notes, setNotes] = useState('');
  const [homework, setHomework] = useState('');
  const [chosen, setChosen] = useState<boolean>();
  // A missed class follows the agreement; a cancelled one is not counted unless chosen.
  const counted = chosen ?? (status === 'absent' && countAbsent);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function save() {
    setBusy(true);
    setError('');
    try {
      await onSave(
        status === 'completed'
          ? { status, actualDurationMinutes: Number(minutes), topic, notes, homework }
          : { status, notes, counted },
      );
      onClose();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not save attendance.');
    } finally {
      setBusy(false);
    }
  }
  const fields = [
    ...(status === 'completed'
      ? [
          { label: 'Actual minutes', value: minutes, set: setMinutes, max: 3 },
          { label: 'Lesson topic', value: topic, set: setTopic, max: 500 },
          { label: 'Homework', value: homework, set: setHomework, max: 500 },
        ]
      : []),
    { label: 'Notes', value: notes, set: setNotes, max: 2000 },
  ];
  return (
    <View className="gap-3 rounded-xl border p-3" style={{ borderColor: palette.border }}>
      <View className="flex-row items-center gap-2">
        <Icon name="students" color={palette.accent} size={20} />
        <Text
          accessibilityRole="header"
          className="text-lg font-bold"
          style={{ color: palette.text }}
        >
          Attendance
        </Text>
      </View>
      <View className="flex-row flex-wrap gap-2">
        {attendanceOutcomes
          .filter((item) => started || item === 'cancelled')
          .map((item) => (
            <Pressable
              key={item}
              accessibilityRole="button"
              accessibilityState={{ selected: status === item }}
              disabled={busy}
              className="min-h-11 flex-row items-center gap-1.5 rounded-full border px-3"
              onPress={() => {
                setStatus(item);
                setChosen(undefined);
              }}
              style={{
                borderColor: status === item ? palette.accent : palette.border,
                backgroundColor: status === item ? palette.accent + '26' : palette.background,
              }}
            >
              <Icon
                name={item === 'completed' ? 'check' : 'due'}
                color={item === 'completed' ? palette.accent : palette.danger}
                size={15}
              />
              <Text style={{ color: palette.text }}>{outcomeLabels[item]}</Text>
            </Pressable>
          ))}
      </View>
      {status !== 'completed' && (
        <Group>
          <ToggleRow
            title="Count this class for payment"
            detail="Off keeps it open. Use Reschedule to teach it another day."
            label="Count this class for payment"
            value={counted}
            onChange={setChosen}
            disabled={busy}
          />
        </Group>
      )}
      {fields.map(({ label, value, set, max }) => (
        <View key={label} className="gap-1">
          <Text style={{ color: palette.text }}>{label}</Text>
          <TextInput
            accessibilityLabel={label}
            editable={!busy}
            value={value}
            maxLength={max}
            onChangeText={set}
            keyboardType={label === 'Actual minutes' ? 'numeric' : 'default'}
            className="min-h-11 rounded-lg border px-3"
            style={{ borderColor: palette.border, color: palette.text }}
          />
        </View>
      ))}
      {!!error && (
        <Text accessibilityRole="alert" style={{ color: palette.danger }}>
          {error}
        </Text>
      )}
      <Text style={{ color: palette.secondary }}>
        Check the details before saving. This result will be kept in class history.
      </Text>
      <MainButton
        label={busy ? 'Saving…' : 'Save attendance'}
        disabled={busy}
        onPress={() => void save()}
      />
      <Pressable
        accessibilityRole="button"
        disabled={busy}
        onPress={onClose}
        className="min-h-11 justify-center"
      >
        <Text style={{ color: palette.secondary }}>Close without saving</Text>
      </Pressable>
    </View>
  );
}

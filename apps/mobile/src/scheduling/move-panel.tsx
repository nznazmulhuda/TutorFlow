import { useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';
import { replacementInput, type ReplacementInput } from '@tutorflow/validation';
import { MainButton } from '../auth/auth-controls';
import { useAppearance } from '../workspace/appearance';

export function MovePanel({
  defaultDate,
  timezone,
  onSave,
  onClose,
}: {
  defaultDate: string;
  timezone: string;
  onSave: (input: ReplacementInput) => Promise<void>;
  onClose: () => void;
}) {
  const { palette } = useAppearance();
  const [date, setDate] = useState(defaultDate);
  const [time, setTime] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function save() {
    const parsed = replacementInput.safeParse({ localDate: date.trim(), startTime: time.trim() });
    if (!parsed.success) {
      setError('Enter a valid date and a 24-hour start time.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      await onSave(parsed.data);
      onClose();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not move this class.');
    } finally {
      setBusy(false);
    }
  }
  return (
    <View className="gap-2 rounded-xl border p-3" style={{ borderColor: palette.border }}>
      <Text style={{ color: palette.secondary }}>
        Only this class moves. The weekly routine stays the same. Time zone: {timezone}.
      </Text>
      {[
        { label: 'New date (YYYY-MM-DD)', value: date, change: setDate },
        { label: 'New time (24-hour)', value: time, change: setTime },
      ].map(({ label, value, change }) => (
        <View className="gap-1" key={label}>
          <Text style={{ color: palette.text }}>{label}</Text>
          <TextInput
            accessibilityLabel={label}
            editable={!busy}
            value={value}
            onChangeText={change}
            className="min-h-11 rounded-lg border px-3"
            style={{ color: palette.text, borderColor: palette.border }}
          />
        </View>
      ))}
      {!!error && (
        <Text accessibilityRole="alert" style={{ color: palette.danger }}>
          {error}
        </Text>
      )}
      <MainButton
        label={busy ? 'Saving…' : 'Save new time'}
        disabled={busy}
        onPress={() => void save()}
      />
      <Pressable
        accessibilityRole="button"
        disabled={busy}
        onPress={onClose}
        className="min-h-11 justify-center"
      >
        <Text style={{ color: palette.secondary }}>Close without moving</Text>
      </Pressable>
    </View>
  );
}

import { useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';
import { useAppearance } from '../workspace/appearance';
import { formatTimeInput, splitClock, to24Hour, type Period } from './time-input';

/** A 12-hour time with an AM/PM switch. The stored value stays 24-hour HH:MM. */
export function TimeField({
  label,
  value,
  change,
  disabled = false,
}: {
  label: string;
  value: string;
  change: (value: string) => void;
  disabled?: boolean;
}) {
  const { palette } = useAppearance();
  const [text, setText] = useState(() => splitClock(value).text);
  // Most tuition is after noon, and the switch is always on screen.
  const [period, setPeriod] = useState<Period>(() => splitClock(value).period);
  function update(nextText: string, nextPeriod: Period) {
    setText(nextText);
    setPeriod(nextPeriod);
    change(to24Hour(nextText, nextPeriod));
  }
  return (
    <View className="gap-1.5">
      <Text style={{ color: palette.secondary }} className="text-sm font-semibold">
        {label}
      </Text>
      <View className="flex-row gap-2">
        <TextInput
          accessibilityLabel={label}
          editable={!disabled}
          value={text}
          onChangeText={(next) => update(formatTimeInput(next), period)}
          keyboardType="number-pad"
          placeholder="04:00"
          placeholderTextColor={palette.secondary}
          className="min-h-12 min-w-0 flex-1 rounded-xl border px-4 text-base"
          style={{
            color: palette.text,
            borderColor: palette.border,
            backgroundColor: palette.surface,
          }}
        />
        {(['AM', 'PM'] as const).map((option) => {
          const chosen = option === period;
          return (
            <Pressable
              key={option}
              accessibilityRole="button"
              accessibilityState={{ selected: chosen, disabled }}
              disabled={disabled}
              onPress={() => update(text, option)}
              className="min-h-12 w-14 items-center justify-center rounded-xl"
              style={{ backgroundColor: chosen ? palette.accent : palette.surface }}
            >
              <Text
                className="font-bold"
                style={{ color: chosen ? palette.background : palette.text }}
              >
                {option}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

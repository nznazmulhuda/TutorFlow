import { Pressable, Text } from 'react-native';

export const fieldClass =
  'min-h-12 w-full rounded-xl border border-flow-line bg-flow-raised px-4 text-base text-flow-text';

export function MainButton({
  label,
  disabled = false,
  onPress,
}: {
  label: string;
  disabled?: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      disabled={disabled}
      className={`min-h-12 items-center justify-center rounded-xl px-4 ${disabled ? 'bg-flow-muted' : 'bg-flow-primary active:opacity-80'}`}
      onPress={onPress}
    >
      <Text
        className={`text-base font-semibold ${disabled ? 'text-flow-secondary' : 'text-flow-bg'}`}
      >
        {label}
      </Text>
    </Pressable>
  );
}

export function TextAction({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress} className="min-h-12 justify-center">
      <Text className="text-sm font-semibold text-flow-primary">{label}</Text>
    </Pressable>
  );
}

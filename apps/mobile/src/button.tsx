import { cva } from 'class-variance-authority';
import { Pressable, Text } from 'react-native';

const buttonStyle = cva('self-start rounded-xl px-5 py-3', {
  variants: { disabled: { true: 'bg-emerald-900', false: 'bg-emerald-300' } },
});

export function Button({
  label,
  onPress,
  disabled,
}: {
  label: string;
  onPress: () => void;
  disabled: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      disabled={disabled}
      className={buttonStyle({ disabled })}
      onPress={onPress}
    >
      <Text className="font-semibold text-emerald-950">{label}</Text>
    </Pressable>
  );
}

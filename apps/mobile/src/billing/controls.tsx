import type { ReactNode } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';
import { useAppearance } from '../workspace/appearance';

export function amountMinor(value: string) {
  const raw = value.trim();
  if (!/^\d{1,14}(\.\d{1,2})?$/.test(raw))
    throw new Error('Enter an amount in BDT with up to two decimal places.');
  const [whole = '', fraction = ''] = raw.split('.');
  const amount = BigInt(whole) * 100n + BigInt(fraction.padEnd(2, '0'));
  if (amount <= 0n || amount > BigInt(Number.MAX_SAFE_INTEGER))
    throw new Error('Enter a valid amount greater than zero.');
  return Number(amount);
}

export { taka } from './format-taka';

export function Card({ title, children }: { title: string; children: ReactNode }) {
  const { palette } = useAppearance();
  return (
    <View
      className="gap-4 rounded-2xl border p-4"
      style={{ borderColor: palette.border, backgroundColor: palette.surface }}
    >
      <Text
        accessibilityRole="header"
        className="text-xl font-semibold"
        style={{ color: palette.text }}
      >
        {title}
      </Text>
      {children}
    </View>
  );
}

export function Choice({
  title,
  selected,
  onPress,
  disabled = false,
  label,
}: {
  title: string;
  /** Fuller name for screen readers when the visible title is short. */
  label?: string;
  selected?: boolean;
  onPress: () => void;
  disabled?: boolean;
}) {
  const { palette } = useAppearance();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected, disabled }}
      disabled={disabled}
      className="min-h-11 items-center justify-center rounded-lg border px-3"
      style={{
        borderColor: selected ? palette.accent : palette.border,
        opacity: disabled ? 0.5 : 1,
      }}
      onPress={onPress}
    >
      <Text style={{ color: selected ? palette.accent : palette.text }}>{title}</Text>
    </Pressable>
  );
}

export function Field({
  label,
  value,
  change,
  numeric = false,
  disabled = false,
}: {
  label: string;
  value: string;
  change: (value: string) => void;
  numeric?: boolean;
  disabled?: boolean;
}) {
  const { palette } = useAppearance();
  return (
    <View className="gap-1">
      <Text style={{ color: palette.secondary }}>{label}</Text>
      <TextInput
        accessibilityLabel={label}
        value={value}
        editable={!disabled}
        onChangeText={change}
        keyboardType={numeric ? 'decimal-pad' : 'default'}
        className="min-h-12 rounded-lg border px-3"
        style={{ borderColor: palette.border, color: palette.text }}
      />
    </View>
  );
}

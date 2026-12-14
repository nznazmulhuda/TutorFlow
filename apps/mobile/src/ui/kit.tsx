import type { ReactNode } from 'react';
import { Pressable, Switch, Text, View } from 'react-native';
import { useAppearance } from '../workspace/appearance';
import { Icon, type IconName } from '../workspace/icon';

const hues = ['#12E0B4', '#6BC2D1', '#E9A8D0', '#EACA78'];

/** The same person keeps the same colour on every screen. */
export function Avatar({ name, size = 40 }: { name: string; size?: number }) {
  const { palette } = useAppearance();
  const initials = name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0])
    .join('')
    .toUpperCase();
  const light = palette.background !== '#041514';
  const code = [...name].reduce((sum, letter) => sum + letter.charCodeAt(0), 0);
  const hue = light ? palette.accent : hues[code % hues.length]!;
  return (
    <View
      className="items-center justify-center rounded-full"
      style={{ width: size, height: size, backgroundColor: hue + '2E' }}
    >
      <Text className="font-bold" style={{ color: hue, fontSize: size * 0.36 }}>
        {initials}
      </Text>
    </View>
  );
}

export function Segmented<T extends string>({
  options,
  value,
  onChange,
}: {
  options: ReadonlyArray<{ value: T; label: string }>;
  value: T;
  onChange: (value: T) => void;
}) {
  const { palette } = useAppearance();
  return (
    <View className="flex-row gap-1 rounded-full p-1" style={{ backgroundColor: palette.surface }}>
      {options.map((option) => {
        const chosen = option.value === value;
        return (
          <Pressable
            key={option.value}
            accessibilityRole="button"
            accessibilityState={{ selected: chosen }}
            onPress={() => onChange(option.value)}
            className="min-h-10 flex-1 items-center justify-center rounded-full px-2"
            style={{ backgroundColor: chosen ? palette.accent : 'transparent' }}
          >
            <Text
              className="text-sm font-bold"
              style={{ color: chosen ? palette.background : palette.text }}
            >
              {option.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/** Large square action, such as Call or Message. */
export function ActionTile({
  icon,
  title,
  label,
  onPress,
  disabled = false,
}: {
  icon: IconName;
  title: string;
  label: string;
  onPress: () => void;
  disabled?: boolean;
}) {
  const { palette } = useAppearance();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      className="min-h-[68px] flex-1 items-center justify-center gap-1.5 rounded-xl active:opacity-75"
      style={{ backgroundColor: palette.surface, opacity: disabled ? 0.45 : 1 }}
    >
      <Icon name={icon} color={palette.accent} size={20} />
      <Text className="text-xs font-semibold" style={{ color: palette.text }}>
        {title}
      </Text>
    </Pressable>
  );
}

export function Group({ children }: { children: ReactNode }) {
  const { palette } = useAppearance();
  return (
    <View className="overflow-hidden rounded-2xl" style={{ backgroundColor: palette.surface }}>
      {children}
    </View>
  );
}

/** One tappable line inside a Group. */
export function NavRow({
  icon,
  title,
  detail,
  value,
  onPress,
  label,
}: {
  icon?: IconName;
  title: string;
  detail?: string;
  value?: string;
  onPress?: () => void;
  label?: string;
}) {
  const { palette } = useAppearance();
  return (
    <Pressable
      accessibilityRole={onPress ? 'button' : undefined}
      accessibilityLabel={label}
      disabled={!onPress}
      onPress={onPress}
      className="min-h-[52px] flex-row items-center gap-3 px-4 py-2.5 active:opacity-70"
    >
      {icon && <Icon name={icon} color={palette.accent} size={19} />}
      <View className="min-w-0 flex-1 gap-0.5">
        <Text className="font-medium" style={{ color: palette.text }}>
          {title}
        </Text>
        {!!detail && (
          <Text className="text-xs leading-4" style={{ color: palette.secondary }}>
            {detail}
          </Text>
        )}
      </View>
      {!!value && (
        <Text className="max-w-[55%] text-right text-sm" style={{ color: palette.secondary }}>
          {value}
        </Text>
      )}
      {onPress && <Icon name="chevron" color={palette.secondary} size={14} />}
    </Pressable>
  );
}

/** A switch that stays visible when it is off. */
export function Toggle({
  label,
  value,
  onChange,
  disabled = false,
}: {
  label: string;
  value: boolean;
  onChange: (value: boolean) => void;
  disabled?: boolean;
}) {
  const { palette } = useAppearance();
  return (
    <Switch
      accessibilityLabel={label}
      value={value}
      disabled={disabled}
      onValueChange={onChange}
      trackColor={{ false: palette.secondary + '66', true: palette.accent + '80' }}
      thumbColor={value ? palette.accent : '#F1F5F4'}
    />
  );
}

export function ToggleRow({
  title,
  detail,
  value,
  onChange,
  disabled,
  label,
}: {
  title: string;
  detail?: string;
  value: boolean;
  onChange: (value: boolean) => void;
  disabled?: boolean;
  label: string;
}) {
  const { palette } = useAppearance();
  return (
    <View className="min-h-[52px] flex-row items-center gap-3 px-4 py-3">
      <View className="min-w-0 flex-1 gap-0.5">
        <Text className="font-medium" style={{ color: palette.text }}>
          {title}
        </Text>
        {!!detail && (
          <Text className="text-xs leading-4" style={{ color: palette.secondary }}>
            {detail}
          </Text>
        )}
      </View>
      <Toggle label={label} value={value} onChange={onChange} disabled={disabled} />
    </View>
  );
}

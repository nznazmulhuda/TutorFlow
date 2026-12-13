import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { MonthCalendar } from '../scheduling/month-calendar';
import { useAppearance } from '../workspace/appearance';
import { Icon } from '../workspace/icon';

export function readableDate(value: string) {
  const date = new Date(value + 'T12:00:00Z');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat('en', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(date);
}

/** A tap-to-pick date that stores YYYY-MM-DD, so nobody has to type that format. */
export function DateField({
  label,
  value,
  change,
  disabled = false,
  optional = false,
}: {
  label: string;
  value: string;
  change: (value: string) => void;
  disabled?: boolean;
  optional?: boolean;
}) {
  const { palette } = useAppearance();
  const [view, setView] = useState('');
  const open = !!view;
  const today = new Date().toISOString().slice(0, 10);
  return (
    <View className="gap-1">
      <Text style={{ color: palette.secondary }}>{label}</Text>
      <View className="flex-row items-center gap-2">
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={label}
          accessibilityState={{ expanded: open, disabled }}
          disabled={disabled}
          onPress={() => setView(open ? '' : value || today)}
          className="min-h-12 flex-1 flex-row items-center gap-2 rounded-lg border px-3"
          style={{ borderColor: open ? palette.accent : palette.border }}
        >
          <Icon name="calendar" color={palette.accent} size={17} />
          <Text style={{ color: value ? palette.text : palette.secondary }}>
            {value ? readableDate(value) : 'Choose a date'}
          </Text>
        </Pressable>
        {optional && !!value && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={'Clear ' + label}
            disabled={disabled}
            onPress={() => {
              change('');
              setView('');
            }}
            className="min-h-12 justify-center px-2"
          >
            <Text style={{ color: palette.accent }}>Clear</Text>
          </Pressable>
        )}
      </View>
      {open && !disabled && (
        <MonthCalendar
          years
          selected={value}
          view={view}
          onView={setView}
          onChoose={(date) => {
            change(date);
            setView('');
          }}
        />
      )}
    </View>
  );
}

import { Pressable, Text, View } from 'react-native';
import { useAppearance } from '../workspace/appearance';
import { Icon } from '../workspace/icon';

const weekdays = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export function MonthCalendar({
  selected,
  onChoose,
  view,
  onView,
  years = false,
}: {
  selected: string;
  onChoose: (day: string) => void;
  /** Month on show, when browsing should not change the selected day. */
  view?: string;
  onView?: (day: string) => void;
  years?: boolean;
}) {
  const { palette } = useAppearance();
  const prefix = (view ?? selected).slice(0, 7);
  const start = new Date(prefix + '-01T12:00:00Z');
  const month = start.getUTCMonth();
  const year = start.getUTCFullYear();
  const monthName = new Intl.DateTimeFormat('en', {
    timeZone: 'UTC',
    month: 'long',
    year: 'numeric',
  }).format(start);
  const first = start.getUTCDay();
  const total = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  const weeks = Math.ceil((first + total) / 7);
  const shift = (offset: number) =>
    (onView ?? onChoose)(new Date(Date.UTC(year, month + offset, 1)).toISOString().slice(0, 10));
  return (
    <View className="rounded-2xl px-2 pb-2" style={{ backgroundColor: palette.surface }}>
      <View className="flex-row items-center justify-between">
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Previous month"
          onPress={() => shift(-1)}
          className="h-11 w-11 items-center justify-center"
        >
          <View style={{ transform: [{ rotate: '180deg' }] }}>
            <Icon name="chevron" color={palette.accent} size={17} />
          </View>
        </Pressable>
        {years && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Previous year"
            onPress={() => shift(-12)}
            className="h-11 w-11 items-center justify-center"
          >
            <Text style={{ color: palette.accent }}>-1y</Text>
          </Pressable>
        )}
        <Text accessibilityRole="header" className="font-bold" style={{ color: palette.text }}>
          {monthName}
        </Text>
        {years && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Next year"
            onPress={() => shift(12)}
            className="h-11 w-11 items-center justify-center"
          >
            <Text style={{ color: palette.accent }}>+1y</Text>
          </Pressable>
        )}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Next month"
          onPress={() => shift(1)}
          className="h-11 w-11 items-center justify-center"
        >
          <Icon name="chevron" color={palette.accent} size={17} />
        </Pressable>
      </View>
      <View className="flex-row">
        {weekdays.map((day) => (
          <Text
            key={day}
            className="flex-1 text-center text-[11px]"
            style={{ color: palette.secondary }}
          >
            {day}
          </Text>
        ))}
      </View>
      {Array.from({ length: weeks }, (_, week) => (
        <View key={week} className="flex-row">
          {weekdays.map((key, index) => {
            const day = week * 7 + index - first + 1;
            if (day < 1 || day > total) return <View key={key} className="h-11 flex-1" />;
            const date = prefix + '-' + String(day).padStart(2, '0');
            const active = date === selected;
            return (
              <Pressable
                key={key}
                accessibilityRole="button"
                accessibilityLabel={monthName + ', day ' + day}
                accessibilityState={{ selected: active }}
                onPress={() => onChoose(date)}
                className="h-11 flex-1 items-center justify-center"
              >
                <View
                  // A fresh view per state: Android keeps a square background otherwise.
                  key={active ? 'chosen' : 'plain'}
                  className="h-8 w-8 items-center justify-center rounded-full"
                  // Set here too: Android can drop the class radius when the colour changes.
                  style={{
                    backgroundColor: active ? palette.accent : 'transparent',
                    borderRadius: 16,
                  }}
                >
                  <Text
                    className="text-[13px] font-medium"
                    style={{ color: active ? palette.background : palette.text }}
                  >
                    {day}
                  </Text>
                </View>
              </Pressable>
            );
          })}
        </View>
      ))}
    </View>
  );
}

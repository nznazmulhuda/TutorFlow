import type { ReminderPlan } from '@tutorflow/validation';
import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Platform, Text, View } from 'react-native';
import { ReminderSettings } from '../../src/reminders/settings';
import { openStudentStore } from '../../src/students/store';
import { useGoBack } from '../../src/ui/use-go-back';
import { useWorkspace } from '../../src/workspace/access';
import { useAppearance } from '../../src/workspace/appearance';
import { Icon } from '../../src/workspace/icon';
import { WorkspacePage } from '../../src/workspace/page';

export default function Notifications() {
  const { tutorId, profile } = useWorkspace();
  const { palette } = useAppearance();
  const goBack = useGoBack();
  const [items, setItems] = useState<ReminderPlan[]>();
  const [error, setError] = useState(false);
  const [enabled, setEnabled] = useState(Platform.OS !== 'android');
  useFocusEffect(
    useCallback(() => {
      let active = true;
      setError(false);
      void openStudentStore(tutorId)
        .then((store) => store.readLocalReminders(Date.now(), profile.timezone))
        .then((rows) => {
          if (active) setItems(rows.sort((a, b) => a.at - b.at));
        })
        .catch(() => {
          if (active) setError(true);
        });
      return () => {
        active = false;
      };
    }, [tutorId, profile.timezone]),
  );
  const format = new Intl.DateTimeFormat('en', {
    timeZone: profile.timezone,
    hour: 'numeric',
    minute: '2-digit',
  });
  const dayFormat = new Intl.DateTimeFormat('en', {
    timeZone: profile.timezone,
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  });
  const today = dayFormat.format(Date.now());
  const tomorrow = dayFormat.format(Date.now() + 86_400_000);
  const dayName = (at: number) => {
    const day = dayFormat.format(at);
    return day === today ? 'Today' : day === tomorrow ? 'Tomorrow' : day;
  };
  return (
    <WorkspacePage title="Notifications" onBack={goBack}>
      <ReminderSettings onEnabled={setEnabled} />
      {!enabled ? (
        <Text style={{ color: palette.secondary }}>
          Turn reminders on to be told about classes and overdue fees.
        </Text>
      ) : error || !items?.length ? (
        <Text style={{ color: palette.secondary }}>
          {error
            ? 'Could not read reminder activity.'
            : items
              ? 'No upcoming reminders.'
              : 'Loading reminders…'}
        </Text>
      ) : (
        items.map((item, index) => (
          <View key={item.key} className="gap-2">
            {(index === 0 || dayName(items[index - 1]!.at) !== dayName(item.at)) && (
              <Text
                accessibilityRole="header"
                className="text-sm font-bold"
                style={{ color: palette.text }}
              >
                {dayName(item.at)}
              </Text>
            )}
            <View
              className="flex-row items-start gap-3 rounded-xl p-3"
              style={{ backgroundColor: palette.surface }}
            >
              <View
                className="h-10 w-10 items-center justify-center rounded-lg"
                style={{ backgroundColor: palette.accent + '22' }}
              >
                <Icon name="bell" color={palette.accent} size={19} />
              </View>
              <View className="min-w-0 flex-1 gap-1">
                <Text className="font-bold" style={{ color: palette.text }}>
                  {item.title.replace(/^TutorFlow: /, '')}
                </Text>
                <Text className="text-xs" style={{ color: palette.secondary }}>
                  {item.body}
                </Text>
                <Text className="text-xs" style={{ color: palette.accent }}>
                  {format.format(item.at)}
                </Text>
              </View>
            </View>
          </View>
        ))
      )}
    </WorkspacePage>
  );
}

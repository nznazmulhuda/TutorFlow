import type { ReminderPlan } from '@tutorflow/validation';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { ReminderSettings } from '../../src/reminders/settings';
import { openStudentStore } from '../../src/students/store';
import { useWorkspace } from '../../src/workspace/access';
import { useAppearance } from '../../src/workspace/appearance';
import { Icon } from '../../src/workspace/icon';
import { WorkspacePage } from '../../src/workspace/page';

export default function Notifications() {
  const { tutorId, profile } = useWorkspace();
  const { palette } = useAppearance();
  const router = useRouter();
  const [items, setItems] = useState<ReminderPlan[]>();
  const [error, setError] = useState(false);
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
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
  return (
    <WorkspacePage
      header={
        <View className="flex-row items-center gap-2">
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Back"
            onPress={() => router.back()}
            className="h-11 w-11 items-center justify-center"
          >
            <Icon name="back" color={palette.text} />
          </Pressable>
          <Text
            accessibilityRole="header"
            className="text-[26px] font-bold"
            style={{ color: palette.text }}
          >
            Notifications
          </Text>
        </View>
      }
    >
      <Text className="text-base font-bold" style={{ color: palette.text }}>
        Upcoming reminders
      </Text>
      {error || !items?.length ? (
        <Text style={{ color: palette.secondary }}>
          {error
            ? 'Could not read reminder activity.'
            : items
              ? 'No upcoming reminders.'
              : 'Loading reminders…'}
        </Text>
      ) : (
        items.map((item) => (
          <View
            key={item.key}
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
                {item.title}
              </Text>
              <Text className="text-xs" style={{ color: palette.secondary }}>
                {item.body}
              </Text>
              <Text className="text-xs" style={{ color: palette.accent }}>
                {format.format(item.at)}
              </Text>
            </View>
          </View>
        ))
      )}
      <ReminderSettings />
    </WorkspacePage>
  );
}

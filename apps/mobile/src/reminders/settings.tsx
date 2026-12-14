import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Linking, Platform, Pressable, Text, View } from 'react-native';
import { useWorkspace } from '../workspace/access';
import { useAppearance } from '../workspace/appearance';
import { Toggle } from '../ui/kit';
import {
  refreshLocalReminders,
  reminderTestDelaySeconds,
  remindersEnabled,
  scheduleTestReminder,
  setRemindersEnabled,
} from './service';

export function ReminderSettings({ onEnabled }: { onEnabled?: (on: boolean) => void }) {
  const { tutorId, profile } = useWorkspace();
  const { palette } = useAppearance();
  const [enabled, setEnabled] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  useFocusEffect(
    useCallback(() => {
      if (Platform.OS !== 'android') return;
      let active = true;
      void remindersEnabled(tutorId)
        .then((saved) => {
          if (!active) return;
          setEnabled(saved);
          onEnabled?.(saved);
        })
        .catch(() => {});
      return () => {
        active = false;
      };
    }, [tutorId, onEnabled]),
  );

  if (Platform.OS !== 'android') return null;
  return (
    <View
      className="gap-2 rounded-xl border p-4"
      style={{ borderColor: palette.border, backgroundColor: palette.surface }}
    >
      <Text
        accessibilityRole="header"
        className="text-lg font-semibold"
        style={{ color: palette.text }}
      >
        Android reminders
      </Text>
      <Text style={{ color: palette.secondary }}>
        Class, attendance and tuition reminders. Names and amounts stay out of notifications.
        Android may deliver them late when alarms are restricted.
      </Text>
      <Toggle
        label="Android reminders"
        value={enabled}
        disabled={busy}
        onChange={(value) => {
          setBusy(true);
          setError('');
          setMessage('');
          void (async () => {
            try {
              if (!(await setRemindersEnabled(tutorId, value))) {
                setError('Allow notifications for TutorFlow in Android settings.');
                return;
              }
              setEnabled(value);
              onEnabled?.(value);
              if (value) await refreshLocalReminders(tutorId, profile.timezone);
            } catch {
              setError(
                'Could not refresh reminders. Check Android notification and alarm settings.',
              );
            } finally {
              setBusy(false);
            }
          })();
        }}
      />
      <View className="flex-row flex-wrap gap-3">
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ disabled: !enabled || busy }}
          disabled={!enabled || busy}
          className="min-h-12 justify-center"
          onPress={() => {
            setBusy(true);
            setError('');
            setMessage('');
            void scheduleTestReminder(tutorId)
              .then(() =>
                setMessage(
                  'Test queued for about ' +
                    reminderTestDelaySeconds +
                    ' seconds from now. Lock your phone, then check for the notification and sound.',
                ),
              )
              .catch((reason: unknown) =>
                setError(
                  reason instanceof Error ? reason.message : 'Could not schedule a test reminder.',
                ),
              )
              .finally(() => setBusy(false));
          }}
        >
          <Text style={{ color: !enabled || busy ? palette.secondary : palette.accent }}>
            Queue a test reminder
          </Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          className="min-h-12 justify-center"
          onPress={() =>
            void Linking.openSettings().catch(() =>
              setError('Open TutorFlow’s app settings manually.'),
            )
          }
        >
          <Text style={{ color: palette.accent }}>Android app settings</Text>
        </Pressable>
      </View>
      {enabled && Number(Platform.Version) >= 31 && (
        <Pressable
          accessibilityRole="button"
          className="min-h-12 justify-center self-start"
          onPress={() =>
            // Without this permission Android may hold a reminder back for up to an hour.
            void Linking.sendIntent('android.settings.REQUEST_SCHEDULE_EXACT_ALARM').catch(() =>
              setError('Allow “Alarms & reminders” for TutorFlow in Android settings.'),
            )
          }
        >
          <Text style={{ color: palette.accent }}>Allow on-time alarms</Text>
        </Pressable>
      )}
      {message ? (
        <Text accessibilityLiveRegion="polite" style={{ color: palette.accent }}>
          {message}
        </Text>
      ) : null}
      {error ? (
        <Text accessibilityRole="alert" style={{ color: palette.danger }}>
          {error}
        </Text>
      ) : null}
    </View>
  );
}

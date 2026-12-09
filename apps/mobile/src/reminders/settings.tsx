import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Platform, Switch, Text, View } from 'react-native';
import { useWorkspace } from '../workspace/access';
import { useAppearance } from '../workspace/appearance';
import { refreshLocalReminders, remindersEnabled, setRemindersEnabled } from './service';

export function ReminderSettings() {
  const { tutorId, profile } = useWorkspace();
  const { palette } = useAppearance();
  const [enabled, setEnabled] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useFocusEffect(
    useCallback(() => {
      if (Platform.OS !== 'android') return;
      let active = true;
      void remindersEnabled(tutorId)
        .then((saved) => {
          if (active) setEnabled(saved);
        })
        .catch(() => {});
      return () => {
        active = false;
      };
    }, [tutorId]),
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
      <Switch
        accessibilityLabel="Android reminders"
        value={enabled}
        disabled={busy}
        onValueChange={(value) => {
          setBusy(true);
          setError('');
          void (async () => {
            try {
              if (!(await setRemindersEnabled(tutorId, value))) {
                setError('Allow notifications for TutorFlow in Android settings.');
                return;
              }
              setEnabled(value);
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
      {error ? (
        <Text accessibilityRole="alert" style={{ color: palette.danger }}>
          {error}
        </Text>
      ) : null}
    </View>
  );
}

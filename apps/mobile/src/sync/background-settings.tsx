import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Switch, Text, View } from 'react-native';
import { useWorkspace } from '../workspace/access';
import { useAppearance } from '../workspace/appearance';
import {
  backgroundSyncSupported,
  getBackgroundSyncEnabled,
  setBackgroundSyncEnabled,
} from './background';

export function BackgroundSyncSettings() {
  const { tutorId } = useWorkspace();
  const { palette } = useAppearance();
  const [enabled, setEnabled] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useFocusEffect(
    useCallback(() => {
      if (!backgroundSyncSupported) return;
      let active = true;
      void getBackgroundSyncEnabled(tutorId)
        .then((state) => {
          if (active) setEnabled(state);
        })
        .catch(() => {
          if (active) setError('Could not read your background sync settings.');
        });
      return () => {
        active = false;
      };
    }, [tutorId]),
  );

  if (!backgroundSyncSupported) return null;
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
        Background student sync
      </Text>
      <Text style={{ color: palette.secondary }}>
        Sync student and guardian records when Android allows it. Your schedules, academic records
        and finances remain local.
      </Text>
      <Switch
        accessibilityLabel="Background student sync"
        value={enabled}
        disabled={busy}
        onValueChange={(next) => {
          setBusy(true);
          setError('');
          void setBackgroundSyncEnabled(tutorId, next)
            .then(() => setEnabled(next))
            .catch((reason: unknown) =>
              setError(
                reason instanceof Error ? reason.message : 'Could not change background sync.',
              ),
            )
            .finally(() => setBusy(false));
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

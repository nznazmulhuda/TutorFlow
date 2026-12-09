import { usePathname } from 'expo-router';
import { useEffect } from 'react';
import { AppState, Platform } from 'react-native';
import { useWorkspace } from '../workspace/access';
import { refreshLocalReminders } from './service';

export function ReminderSession() {
  const { tutorId, profile } = useWorkspace();
  const path = usePathname();

  useEffect(() => {
    if (Platform.OS !== 'android') return;
    let active = true;
    const update = () => {
      void refreshLocalReminders(tutorId, profile.timezone, () => active).catch(() => {});
    };
    update();
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') update();
    });
    return () => {
      active = false;
      subscription.remove();
    };
  }, [path, tutorId, profile.timezone]);

  return null;
}

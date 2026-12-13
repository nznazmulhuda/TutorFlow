import { useEffect } from 'react';
import { AppState, Platform } from 'react-native';
import { openStudentStore } from '../students/store';
import { useWorkspace } from '../workspace/access';
import { refreshLocalReminders } from './service';

export function ReminderSession() {
  const { tutorId, profile } = useWorkspace();

  useEffect(() => {
    if (Platform.OS !== 'android') return;
    let active = true;
    let unlisten: (() => void) | undefined;
    let debounce: ReturnType<typeof setTimeout> | undefined;
    const update = () => {
      if (debounce) clearTimeout(debounce);
      debounce = setTimeout(() => {
        void refreshLocalReminders(tutorId, profile.timezone, () => active).catch(() => {});
      }, 170);
    };
    void openStudentStore(tutorId)
      .then((store) => {
        if (active) unlisten = store.onReminderInputsChanged(update);
      })
      .catch(() => {});
    update();
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') update();
    });
    return () => {
      active = false;
      unlisten?.();
      if (debounce) clearTimeout(debounce);
      subscription.remove();
    };
    // Not keyed on the route: data changes and app resume already trigger a refresh.
  }, [tutorId, profile.timezone]);

  return null;
}

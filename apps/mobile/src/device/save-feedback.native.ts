import { AndroidHaptics, performAndroidHapticsAsync } from 'expo-haptics';
import { Platform } from 'react-native';

export function confirmLocalSave() {
  if (Platform.OS === 'android') {
    // Android system haptics honor device settings. Feedback never changes save success.
    void performAndroidHapticsAsync(AndroidHaptics.Confirm).catch(() => {});
  }
}

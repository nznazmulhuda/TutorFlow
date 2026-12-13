import { useFocusEffect } from 'expo-router';
import { useCallback, useRef } from 'react';
import { BackHandler, Platform } from 'react-native';

/** Lets the Android back button close an in-screen view before leaving the screen. */
export function useHardwareBack(onBack?: () => void) {
  const latest = useRef(onBack);
  latest.current = onBack;
  const active = !!onBack;
  useFocusEffect(
    useCallback(() => {
      if (!active || Platform.OS !== 'android') return;
      const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
        latest.current?.();
        return true;
      });
      return () => subscription.remove();
    }, [active]),
  );
}

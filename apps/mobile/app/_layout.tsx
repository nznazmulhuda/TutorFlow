import '../global.css';
import '../src/sync/background';
import { Stack } from 'expo-router';
import { useReducedMotion } from 'react-native-reanimated';
import { StatusBar } from 'react-native';

export default function RootLayout() {
  const reducedMotion = useReducedMotion();
  return (
    <>
      <StatusBar barStyle="light-content" />
      <Stack screenOptions={{ headerShown: false, animation: reducedMotion ? 'none' : 'fade' }} />
    </>
  );
}

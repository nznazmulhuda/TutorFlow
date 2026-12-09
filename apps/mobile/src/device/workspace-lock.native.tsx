import AsyncStorage from '@react-native-async-storage/async-storage';
import { CryptoDigestAlgorithm, digestStringAsync } from 'expo-crypto';
import * as LocalAuthentication from 'expo-local-authentication';
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { AppState, Pressable, Switch, Text, View } from 'react-native';
import { useWorkspace } from '../workspace/access';
import { useAppearance } from '../workspace/appearance';

const LockContext = createContext<{
  enabled: boolean;
  change: (next: boolean) => Promise<void>;
} | null>(null);

async function preferenceKey(tutorId: string) {
  return (
    'tutorflow.device-lock.' +
    (await digestStringAsync(
      CryptoDigestAlgorithm.SHA256,
      JSON.stringify([process.env.EXPO_PUBLIC_FIREBASE_PROJECT_ID, tutorId]),
    ))
  );
}

async function confirmDevice(promptMessage: string) {
  const level = await LocalAuthentication.getEnrolledLevelAsync();
  if (level === LocalAuthentication.SecurityLevel.NONE)
    throw new Error('Set a screen lock on this phone first.');
  const result = await LocalAuthentication.authenticateAsync({
    promptMessage,
    cancelLabel: 'Cancel',
    disableDeviceFallback: false,
    biometricsSecurityLevel: 'strong',
  });
  if (!result.success) throw new Error('Device authentication was not completed.');
}

export function WorkspaceLock({ children }: { children: ReactNode }) {
  const { tutorId, signOut } = useWorkspace();
  const { palette } = useAppearance();
  const [enabled, setEnabled] = useState<boolean>();
  const [locked, setLocked] = useState(true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const promptOpen = useRef(false);

  useEffect(() => {
    let active = true;
    void preferenceKey(tutorId)
      .then((key) => AsyncStorage.getItem(key))
      .then((value) => {
        if (!active) return;
        setEnabled(value === '1');
        setLocked(value === '1');
      })
      .catch(() => {
        if (active) setError('Could not read the app lock setting. Close and reopen TutorFlow.');
      });
    return () => {
      active = false;
    };
  }, [tutorId]);

  useEffect(() => {
    if (!enabled) return;
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'background' && !promptOpen.current) setLocked(true);
    });
    return () => subscription.remove();
  }, [enabled]);

  async function unlock() {
    if (promptOpen.current) return;
    promptOpen.current = true;
    setBusy(true);
    setError('');
    try {
      await confirmDevice('Unlock TutorFlow');
      setLocked(false);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not unlock TutorFlow.');
    } finally {
      promptOpen.current = false;
      setBusy(false);
    }
  }

  async function change(next: boolean) {
    if (promptOpen.current) return;
    promptOpen.current = true;
    try {
      await confirmDevice(next ? 'Turn on TutorFlow app lock' : 'Turn off TutorFlow app lock');
      await AsyncStorage.setItem(await preferenceKey(tutorId), next ? '1' : '0');
      setEnabled(next);
      setLocked(false);
    } finally {
      promptOpen.current = false;
    }
  }

  if (enabled === undefined || locked)
    return (
      <View
        className="flex-1 justify-center gap-4 p-6"
        style={{ backgroundColor: palette.background }}
      >
        <Text
          accessibilityRole="header"
          className="text-2xl font-semibold"
          style={{ color: palette.text }}
        >
          {enabled ? 'TutorFlow is locked' : 'Checking app lock…'}
        </Text>
        {error ? (
          <Text accessibilityRole="alert" style={{ color: palette.danger }}>
            {error}
          </Text>
        ) : null}
        {enabled && (
          <Pressable
            accessibilityRole="button"
            disabled={busy}
            onPress={() => void unlock()}
            className="min-h-12 justify-center self-start"
          >
            <Text style={{ color: palette.accent }}>
              {busy ? 'Unlocking…' : 'Unlock with device security'}
            </Text>
          </Pressable>
        )}
        <Pressable
          accessibilityRole="button"
          disabled={busy}
          onPress={() => void signOut().catch(() => setError('Could not sign out. Try again.'))}
          className="min-h-12 justify-center self-start"
        >
          <Text style={{ color: palette.secondary }}>Sign out and keep local records</Text>
        </Pressable>
      </View>
    );
  return <LockContext.Provider value={{ enabled, change }}>{children}</LockContext.Provider>;
}

export function DeviceLockSettings() {
  const lock = useContext(LockContext);
  const { palette } = useAppearance();
  const [working, setWorking] = useState(false);
  const [error, setError] = useState('');
  if (!lock) return null;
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
        App lock
      </Text>
      <Text style={{ color: palette.secondary }}>
        Require device security after leaving the app. This locks the screen, not the stored
        database.
      </Text>
      <Switch
        accessibilityLabel="Require device security"
        disabled={working}
        value={lock.enabled}
        onValueChange={(value) => {
          setWorking(true);
          setError('');
          void lock
            .change(value)
            .catch((reason: unknown) => {
              setError(reason instanceof Error ? reason.message : 'Could not change app lock.');
            })
            .finally(() => setWorking(false));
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

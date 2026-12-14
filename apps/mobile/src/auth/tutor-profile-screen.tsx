import { tutorProfileInput } from '@tutorflow/validation';
import type { TutorProfile } from '@tutorflow/validation';
import type { User } from 'firebase/auth';
import { Redirect } from 'expo-router';
import { Splash } from '../ui/splash';
import { saveVerifiedProfile } from '../workspace/offline-profile';
import { useEffect, useMemo, useRef, useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, Text, TextInput, View } from 'react-native';
import { fieldClass, MainButton, TextAction } from './auth-controls';
import { makeProfileClient, ProfileServiceError } from './profile-client';

type ProfileUser = Pick<User, 'getIdToken' | 'uid'>;

/** Keeps the verified profile, so Home opens from it without a second wait. */
async function remember(tutorId: string, profile: TutorProfile) {
  const projectId = process.env.EXPO_PUBLIC_FIREBASE_PROJECT_ID;
  if (projectId) await saveVerifiedProfile(projectId, tutorId, profile).catch(() => {});
}

type State =
  | { kind: 'loading' }
  | { kind: 'new' }
  | { kind: 'saved'; profile: TutorProfile }
  | { kind: 'unavailable'; message: string };

function messageFor(error: unknown) {
  if (error instanceof ProfileServiceError) {
    return error.message;
  }
  return 'Could not connect to your profile. Check your connection and try again.';
}

export function TutorProfileScreen({
  user,
  signOut,
}: {
  user: ProfileUser;
  signOut: () => Promise<void>;
}) {
  const api = useMemo(
    () =>
      makeProfileClient(process.env.EXPO_PUBLIC_TUTORFLOW_API_ORIGIN, (force) =>
        user.getIdToken(force),
      ),
    [user],
  );
  const [state, setState] = useState<State>({ kind: 'loading' });
  const [displayName, setDisplayName] = useState('');
  const [timezone, setTimezone] = useState('Asia/Dhaka');
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const activeSave = useRef<AbortController | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    if (!api) return;
    void api.load(controller.signal).then(
      async (profile) => {
        if (profile && !controller.signal.aborted) await remember(user.uid, profile);
        if (!controller.signal.aborted)
          setState(profile ? { kind: 'saved', profile } : { kind: 'new' });
      },
      (reason: unknown) => {
        if (!controller.signal.aborted)
          setState({ kind: 'unavailable', message: messageFor(reason) });
      },
    );
    return () => controller.abort();
  }, [api, attempt, user.uid]);

  useEffect(() => () => activeSave.current?.abort(), []);

  const save = async () => {
    if (!api || activeSave.current) return;
    const parsed = tutorProfileInput.safeParse({ displayName, timezone, currency: 'BDT' });
    if (!parsed.success) {
      setError(
        parsed.error.issues[0]?.path[0] === 'displayName'
          ? 'Enter a display name with at least two characters.'
          : 'Enter a valid time zone, such as Asia/Dhaka.',
      );
      return;
    }
    const controller = new AbortController();
    activeSave.current = controller;
    setError(undefined);
    setBusy(true);
    try {
      const profile = await api.save(parsed.data, controller.signal);
      await remember(user.uid, profile);
      if (!controller.signal.aborted) setState({ kind: 'saved', profile });
    } catch (reason) {
      if (!controller.signal.aborted) setError(messageFor(reason));
    } finally {
      if (activeSave.current === controller) activeSave.current = null;
      if (!controller.signal.aborted) setBusy(false);
    }
  };

  async function leave() {
    setError(undefined);
    setBusy(true);
    try {
      await signOut();
    } catch {
      setError('Could not sign out. Please try again.');
      setBusy(false);
    }
  }

  // A finished profile goes straight to Home, with no screen in between.
  if (state.kind === 'saved') return <Redirect href="/workspace" />;
  if (api && state.kind === 'loading') return <Splash />;
  return (
    <KeyboardAvoidingView
      className="flex-1 bg-flow-bg"
      behavior={Platform.OS === 'web' ? undefined : 'padding'}
    >
      <ScrollView
        className="flex-1 bg-flow-bg"
        contentContainerClassName="grow justify-center px-5 py-12"
      >
        <View className="w-full max-w-md gap-4 self-center">
          <Text className="mb-4 text-3xl font-bold tracking-tight text-flow-text">TutorFlow</Text>
          <Text
            accessibilityRole="header"
            className="text-3xl font-bold tracking-tight text-flow-text"
          >
            Set up your tutor profile
          </Text>
          {!api && (
            <Text accessibilityRole="alert" className="text-base leading-6 text-flow-secondary">
              Your email is verified. This preview is not connected to a profile service yet.
            </Text>
          )}
          {api && state.kind === 'unavailable' && (
            <>
              <Text accessibilityRole="alert" className="text-base leading-6 text-flow-error">
                {state.message}
              </Text>
              <MainButton
                label="Try again"
                disabled={busy}
                onPress={() => {
                  setState({ kind: 'loading' });
                  setAttempt((previous) => previous + 1);
                }}
              />
            </>
          )}
          {api && state.kind === 'new' && (
            <>
              <Text className="text-base leading-6 text-flow-secondary">
                Choose the name and time zone you use for tutoring. Tuition is recorded in BDT.
              </Text>
              <View className="gap-2">
                <Text className="text-sm font-semibold text-flow-text">Display name</Text>
                <TextInput
                  accessibilityLabel="Display name"
                  autoComplete="name"
                  value={displayName}
                  onChangeText={setDisplayName}
                  editable={!busy}
                  maxLength={120}
                  className={fieldClass}
                />
              </View>
              <View className="gap-2">
                <Text className="text-sm font-semibold text-flow-text">Time zone</Text>
                <TextInput
                  accessibilityLabel="Time zone"
                  autoCapitalize="none"
                  autoCorrect={false}
                  value={timezone}
                  onChangeText={setTimezone}
                  editable={!busy}
                  maxLength={64}
                  className={fieldClass}
                />
              </View>
              <MainButton
                label={busy ? 'Saving profile…' : 'Save tutor profile'}
                onPress={() => void save()}
                disabled={busy}
              />
            </>
          )}
          {error && (
            <Text accessibilityRole="alert" className="text-sm text-flow-error">
              {error}
            </Text>
          )}
          {!busy && <TextAction label="Sign out" onPress={() => void leave()} />}
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

import { FirebaseError } from 'firebase/app';
import type { User } from 'firebase/auth';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { openWebAuth } from './web-session';

type Mode = 'sign-in' | 'register' | 'reset';
type Session = ReturnType<typeof openWebAuth>;

const copy: Record<Mode, { title: string; description: string; action: string }> = {
  'sign-in': {
    title: 'Sign in',
    description: 'Welcome back. Continue to your tutoring workspace.',
    action: 'Sign in',
  },
  register: {
    title: 'Create your account',
    description: 'Use an email address you can access to verify your account.',
    action: 'Create account',
  },
  reset: {
    title: 'Reset your password',
    description: 'Enter the email address you use for TutorFlow.',
    action: 'Send reset link',
  },
};

function readableError(error: unknown) {
  if (error instanceof FirebaseError) {
    switch (error.code) {
      case 'auth/invalid-credential':
      case 'auth/wrong-password':
      case 'auth/user-not-found':
        return 'That email or password does not match. Check both and try again.';
      case 'auth/invalid-email':
        return 'Enter a valid email address.';
      case 'auth/email-already-in-use':
        return 'This email is already registered. Sign in or reset your password.';
      case 'auth/weak-password':
      case 'auth/password-does-not-meet-requirements':
        return 'Choose a stronger password and try again.';
      case 'auth/network-request-failed':
        return 'Check your internet connection, then try again.';
      case 'auth/too-many-requests':
        return 'Too many attempts. Wait a moment and try again.';
    }
  }
  return 'Could not finish. Please try again.';
}

function MainButton({
  label,
  disabled = false,
  onPress,
}: {
  label: string;
  disabled?: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      disabled={disabled}
      className={`min-h-12 items-center justify-center rounded-xl px-4 ${disabled ? 'bg-flow-muted' : 'bg-flow-primary active:opacity-80'}`}
      onPress={onPress}
    >
      <Text
        className={`text-base font-semibold ${disabled ? 'text-flow-secondary' : 'text-flow-bg'}`}
      >
        {label}
      </Text>
    </Pressable>
  );
}

function TextAction({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress} className="min-h-12 justify-center">
      <Text className="text-sm font-semibold text-flow-primary">{label}</Text>
    </Pressable>
  );
}

export function SignInScreen() {
  const [auth, setAuth] = useState<Session | undefined>(undefined);
  const [user, setUser] = useState<User | null>(null);
  const [verified, setVerified] = useState(false);
  const [mode, setMode] = useState<Mode>('sign-in');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [remember, setRemember] = useState(false);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ text: string; error?: boolean }>();
  const [loading, setLoading] = useState(true);
  const { title, description, action } = copy[mode];

  useEffect(() => {
    try {
      const session = openWebAuth();
      setAuth(session);
      if (!session) {
        setLoading(false);
        return;
      }
      return session.subscribe((next) => {
        setUser(next);
        setVerified(next?.emailVerified ?? false);
        setPassword('');
        setFeedback(undefined);
        setLoading(false);
      });
    } catch {
      setAuth(null);
      setLoading(false);
    }
  }, []);

  const switchMode = (next: Mode) => {
    setMode(next);
    setPassword('');
    setFeedback(undefined);
  };

  async function run(work: () => Promise<void>) {
    if (busy) return;
    setFeedback(undefined);
    setBusy(true);
    try {
      await work();
    } catch (error) {
      setFeedback({ text: readableError(error), error: true });
    } finally {
      setBusy(false);
    }
  }

  const submit = () => {
    if (!auth) return;
    void run(async () => {
      if (mode === 'reset') {
        await auth.requestPasswordReset(email);
        setFeedback({
          text: 'If this address is registered, a password reset link is on its way.',
        });
      } else if (mode === 'register') {
        await auth.createAccount(email, password);
      } else {
        await auth.signIn(email, password, remember);
      }
    });
  };

  const fieldClass =
    'min-h-12 w-full rounded-xl border border-flow-line bg-flow-raised px-4 text-base text-flow-text';

  return (
    <ScrollView
      className="flex-1 bg-flow-bg"
      contentContainerClassName="grow justify-center px-5 py-12"
    >
      <View className="w-full max-w-md self-center">
        <Text className="mb-10 text-3xl font-bold tracking-tight text-flow-text">TutorFlow</Text>
        <Text
          accessibilityRole="header"
          className="text-3xl font-bold tracking-tight text-flow-text"
        >
          {user ? (verified ? 'Email verified' : 'Verify your email') : title}
        </Text>
        <Text className="mb-7 mt-2 text-base leading-6 text-flow-secondary">
          {user
            ? verified
              ? 'Your session is active. The tutoring workspace is not available in this preview yet.'
              : 'Send a verification link to your account email, then come back here to continue.'
            : description}
        </Text>
        {loading && (
          <Text accessibilityLiveRegion="polite" className="text-flow-secondary">
            Checking session…
          </Text>
        )}
        {!loading && !auth && (
          <View className="rounded-xl border border-flow-line bg-flow-raised px-4 py-4">
            <Text accessibilityRole="alert" className="text-base leading-6 text-flow-text">
              Sign-in is unavailable in this preview. The Firebase test project is not connected
              yet.
            </Text>
          </View>
        )}
        {!loading && auth && !user && (
          <View className="gap-3">
            <Text className="text-sm font-semibold text-flow-text">Email address</Text>
            <TextInput
              accessibilityLabel="Email address"
              autoCapitalize="none"
              autoComplete="email"
              keyboardType="email-address"
              editable={!busy}
              onChangeText={setEmail}
              value={email}
              className={fieldClass}
            />
            {mode !== 'reset' && (
              <>
                <Text className="mt-2 text-sm font-semibold text-flow-text">Password</Text>
                <TextInput
                  accessibilityLabel="Password"
                  autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
                  onChangeText={setPassword}
                  value={password}
                  editable={!busy}
                  secureTextEntry
                  className={fieldClass}
                />
              </>
            )}
            {mode === 'sign-in' && (
              <View className="flex-row flex-wrap items-center justify-between gap-x-4">
                <Pressable
                  accessibilityRole="checkbox"
                  accessibilityLabel="Remember this device"
                  accessibilityState={{ checked: remember, disabled: busy }}
                  disabled={busy}
                  className="min-h-12 flex-row items-center gap-2"
                  onPress={() => setRemember((previous) => !previous)}
                >
                  <View
                    className={`h-4 w-4 rounded border border-flow-primary ${remember ? 'bg-flow-primary' : ''}`}
                  />
                  <Text className="text-sm text-flow-secondary">Remember this device</Text>
                </Pressable>
                {!busy && (
                  <TextAction label="Forgot password?" onPress={() => switchMode('reset')} />
                )}
              </View>
            )}
            <MainButton
              label={busy ? 'Please wait…' : action}
              disabled={busy || !email.trim() || (mode !== 'reset' && !password)}
              onPress={submit}
            />
            {!busy && (
              <TextAction
                label={mode === 'sign-in' ? 'Create an account' : 'Back to sign in'}
                onPress={() => switchMode(mode === 'sign-in' ? 'register' : 'sign-in')}
              />
            )}
          </View>
        )}
        {!loading && auth && user && (
          <View className="gap-3">
            {!verified && (
              <>
                <MainButton
                  label="Send verification email"
                  disabled={busy}
                  onPress={() =>
                    void run(async () => {
                      await auth.requestVerification();
                      setFeedback({ text: 'Verification email sent. Check your inbox.' });
                    })
                  }
                />
                {!busy && (
                  <TextAction
                    label="I verified my email"
                    onPress={() =>
                      void run(async () => {
                        const complete = await auth.refreshVerification();
                        setVerified(complete);
                        if (!complete) setFeedback({ text: 'Open the link in your email first.' });
                      })
                    }
                  />
                )}
              </>
            )}
            {!busy && <TextAction label="Sign out" onPress={() => void run(auth.signOut)} />}
          </View>
        )}
        {feedback && (
          <Text
            accessibilityRole={feedback.error ? 'alert' : undefined}
            accessibilityLiveRegion="polite"
            className={`mt-4 text-sm leading-5 ${feedback.error ? 'text-flow-error' : 'text-flow-secondary'}`}
          >
            {feedback.text}
          </Text>
        )}
      </View>
    </ScrollView>
  );
}

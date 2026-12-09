import { Link } from 'expo-router';
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { BackgroundSyncSettings } from '../../src/sync/background-settings';
import { DeviceLockSettings } from '../../src/device/workspace-lock';
import { ReminderSettings } from '../../src/reminders/settings';
import { useWorkspace } from '../../src/workspace/access';
import { appearanceChoices, useAppearance } from '../../src/workspace/appearance';
import { WorkspacePage } from '../../src/workspace/page';

export default function WorkspaceMore() {
  const { profile, signOut } = useWorkspace();
  const { appearance, choose, palette } = useAppearance();
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [confirmSignOut, setConfirmSignOut] = useState(false);
  async function run(work: () => Promise<void>, failure: string) {
    if (busy) return;
    setBusy(true);
    setError(undefined);
    try {
      await work();
    } catch {
      setError(failure);
    } finally {
      setBusy(false);
    }
  }

  return (
    <WorkspacePage title="More">
      <DeviceLockSettings />
      <ReminderSettings />
      <BackgroundSyncSettings />
      <Link href="/workspace/finance-report" asChild>
        <Pressable accessibilityRole="link" className="min-h-12 justify-center self-start">
          <Text className="text-base font-semibold" style={{ color: palette.accent }}>
            Monthly finances
          </Text>
        </Pressable>
      </Link>
      <Link href="/workspace/progress" asChild>
        <Pressable accessibilityRole="link" className="min-h-12 justify-center self-start">
          <Text className="text-base font-semibold" style={{ color: palette.accent }}>
            Student progress
          </Text>
        </Pressable>
      </Link>
      <Link href="/workspace/exams" asChild>
        <Pressable accessibilityRole="link" className="min-h-12 justify-center self-start">
          <Text className="text-base font-semibold" style={{ color: palette.accent }}>
            Exams
          </Text>
        </Pressable>
      </Link>
      <Link href="/workspace/syllabus" asChild>
        <Pressable accessibilityRole="link" className="min-h-12 justify-center self-start">
          <Text className="text-base font-semibold" style={{ color: palette.accent }}>
            Syllabus
          </Text>
        </Pressable>
      </Link>
      <Link href="/workspace/homework" asChild>
        <Pressable accessibilityRole="link" className="min-h-12 justify-center self-start">
          <Text className="text-base font-semibold" style={{ color: palette.accent }}>
            Homework
          </Text>
        </Pressable>
      </Link>
      <View
        className="gap-1 rounded-xl border p-5"
        style={{ borderColor: palette.border, backgroundColor: palette.surface }}
      >
        <Text
          accessibilityRole="header"
          style={{ color: palette.text }}
          className="text-lg font-semibold"
        >
          Tutor profile
        </Text>
        <Text style={{ color: palette.secondary }} className="text-base">
          {profile.displayName}
        </Text>
        <Text style={{ color: palette.secondary }} className="text-base">
          {profile.timezone} · {profile.currency}
        </Text>
      </View>
      <View className="gap-3">
        <Text
          accessibilityRole="header"
          style={{ color: palette.text }}
          className="text-lg font-semibold"
        >
          Appearance
        </Text>
        <View
          accessibilityRole="radiogroup"
          accessibilityLabel="Appearance"
          className="flex-row flex-wrap gap-2"
        >
          {appearanceChoices.map((mode) => (
            <Pressable
              key={mode}
              accessibilityRole="radio"
              accessibilityLabel={mode[0].toUpperCase() + mode.slice(1)}
              aria-checked={appearance === mode}
              accessibilityState={{ checked: appearance === mode, disabled: busy }}
              disabled={busy}
              onPress={() =>
                void run(() => choose(mode), 'This device could not save your appearance.')
              }
              className="min-h-12 justify-center rounded-xl border px-4"
              style={{
                borderColor: appearance === mode ? palette.accent : palette.border,
                backgroundColor: palette.surface,
              }}
            >
              <Text
                style={{ color: appearance === mode ? palette.accent : palette.text }}
                className="text-base capitalize"
              >
                {mode}
              </Text>
            </Pressable>
          ))}
        </View>
      </View>
      {error && (
        <Text accessibilityRole="alert" style={{ color: palette.danger }}>
          {error}
        </Text>
      )}
      {confirmSignOut ? (
        <View
          className="gap-2 rounded-xl border p-4"
          style={{ borderColor: palette.border, backgroundColor: palette.surface }}
        >
          <Text
            accessibilityRole="header"
            style={{ color: palette.text }}
            className="font-semibold text-lg"
          >
            Sign out?
          </Text>
          <Text style={{ color: palette.secondary }}>
            Unsynced student and guardian records stay in this browser. Sign back in with the same
            account to access them.
          </Text>
          <Pressable
            accessibilityRole="button"
            disabled={busy}
            onPress={() => void run(signOut, 'Could not sign out. Please try again.')}
            className="min-h-12 self-start justify-center"
          >
            <Text style={{ color: palette.accent }} className="font-semibold">
              Sign out and keep local records
            </Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            disabled={busy}
            onPress={() => setConfirmSignOut(false)}
            className="min-h-12 self-start justify-center"
          >
            <Text style={{ color: palette.text }}>Stay signed in</Text>
          </Pressable>
        </View>
      ) : (
        <Pressable
          accessibilityRole="button"
          disabled={busy}
          onPress={() => setConfirmSignOut(true)}
          className="min-h-12 self-start justify-center"
        >
          <Text style={{ color: palette.accent }} className="text-base font-semibold">
            Sign out
          </Text>
        </Pressable>
      )}
    </WorkspacePage>
  );
}

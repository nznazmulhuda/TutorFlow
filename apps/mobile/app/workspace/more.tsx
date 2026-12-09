import { Link } from 'expo-router';
import { useRef, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { openStudentStore } from '../../src/students/store';
import type { PendingChanges } from '../../src/sync/pending-changes';
import { WorkspaceSyncSettings } from '../../src/sync/workspace-sync-settings';
import { BackgroundSyncSettings } from '../../src/sync/background-settings';
import { DeviceLockSettings } from '../../src/device/workspace-lock';
import { ReminderSettings } from '../../src/reminders/settings';
import { useWorkspace } from '../../src/workspace/access';
import { appearanceChoices, useAppearance } from '../../src/workspace/appearance';
import { WorkspacePage } from '../../src/workspace/page';

export default function WorkspaceMore() {
  const { profile, signOut, tutorId } = useWorkspace();
  const { appearance, choose, palette } = useAppearance();
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [confirmSignOut, setConfirmSignOut] = useState<PendingChanges | 'checking'>();
  const checkGeneration = useRef(0);
  function cancelSignOut() {
    checkGeneration.current += 1;
    setConfirmSignOut(undefined);
  }
  async function prepareSignOut() {
    const generation = ++checkGeneration.current;
    setConfirmSignOut('checking');
    let timeout: ReturnType<typeof setTimeout> | undefined;
    let status: PendingChanges = 'unknown';
    try {
      status = await Promise.race([
        openStudentStore(tutorId).then((store) => store.pendingSyncStatus()),
        new Promise<'unknown'>((resolve) => {
          timeout = setTimeout(() => resolve('unknown'), 3500);
        }),
      ]);
    } catch {
      /* Avoid reporting a false clean state on storage errors. */
    } finally {
      if (timeout) clearTimeout(timeout);
    }
    if (checkGeneration.current === generation) setConfirmSignOut(status);
  }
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
      <WorkspaceSyncSettings />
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
          <Text accessibilityLiveRegion="polite" style={{ color: palette.secondary }}>
            {confirmSignOut === 'checking'
              ? 'Checking for changes saved only on this device…'
              : confirmSignOut === 'pending'
                ? 'Some changes have not reached the cloud. They will stay on this device.'
                : confirmSignOut === 'unknown'
                  ? 'TutorFlow could not confirm that all changes synced. Local records will stay on this device.'
                  : 'No pending sync changes were found. Local records will stay on this device.'}
          </Text>
          {confirmSignOut !== 'checking' && (
            <Text style={{ color: palette.secondary }}>
              Sign back in with the same account while online to access this workspace again.
            </Text>
          )}
          <Pressable
            accessibilityRole="button"
            disabled={busy || confirmSignOut === 'checking'}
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
            onPress={cancelSignOut}
            className="min-h-12 self-start justify-center"
          >
            <Text style={{ color: palette.text }}>Stay signed in</Text>
          </Pressable>
        </View>
      ) : (
        <Pressable
          accessibilityRole="button"
          disabled={busy}
          onPress={() => void prepareSignOut()}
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

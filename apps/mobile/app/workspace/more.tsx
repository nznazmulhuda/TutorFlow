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
import { Icon, type IconName } from '../../src/workspace/icon';
import { WorkspacePage } from '../../src/workspace/page';

const tools = [
  ['/workspace/notifications', 'Notifications', 'bell'],
  ['/workspace/finance-report', 'Reports & analytics', 'chart'],
  ['/workspace/expenses', 'Expenses', 'wallet'],
  ['/workspace/progress', 'Student progress', 'students'],
  ['/workspace/exams', 'Exams', 'calendar'],
  ['/workspace/syllabus', 'Syllabus', 'cap'],
  ['/workspace/homework', 'Homework', 'check'],
] as const satisfies ReadonlyArray<readonly [string, string, IconName]>;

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
    <WorkspacePage title="Settings">
      <View
        className="flex-row items-center gap-3 rounded-xl p-3"
        style={{ backgroundColor: palette.surface }}
      >
        <View
          className="h-12 w-12 items-center justify-center rounded-full"
          style={{ backgroundColor: palette.accent + '2A' }}
        >
          <Icon name="cap" color={palette.accent} />
        </View>
        <View className="min-w-0 flex-1 gap-1">
          <Text className="text-base font-bold" style={{ color: palette.text }}>
            {profile.displayName}
          </Text>
          <Text className="text-xs" style={{ color: palette.secondary }}>
            {profile.timezone} · {profile.currency}
          </Text>
        </View>
      </View>
      <View className="gap-1.5">
        {tools.map(([href, label, icon]) => (
          <Link href={href} asChild key={href}>
            <Pressable
              accessibilityRole="link"
              className="min-h-12 flex-row items-center gap-3 rounded-xl px-3 active:opacity-75"
              style={{ backgroundColor: palette.surface }}
            >
              <Icon name={icon} color={palette.accent} size={19} />
              <Text className="flex-1 font-medium" style={{ color: palette.text }}>
                {label}
              </Text>
              <Icon name="chevron" color={palette.secondary} size={15} />
            </Pressable>
          </Link>
        ))}
      </View>
      <DeviceLockSettings />
      <ReminderSettings />
      <WorkspaceSyncSettings />
      <BackgroundSyncSettings />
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

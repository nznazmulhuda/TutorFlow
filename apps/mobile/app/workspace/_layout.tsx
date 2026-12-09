import { Redirect, Tabs, type ErrorBoundaryProps } from 'expo-router';
import { useState } from 'react';
import { Text, View } from 'react-native';
import { WorkspaceLock } from '../../src/device/workspace-lock';
import {
  AcademicSyncSession,
  BillingSyncSession,
  SchedulingSyncSession,
} from '../../src/sync/academic-session';
import { ReminderSession } from '../../src/reminders/session';
import { MainButton } from '../../src/auth/auth-controls';
import { WorkspaceContext, useWorkspaceAccess } from '../../src/workspace/access';
import { useAppearance, WorkspaceAppearance } from '../../src/workspace/appearance';

function WorkspaceTabs() {
  const { palette } = useAppearance();
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        sceneStyle: { backgroundColor: palette.background },
        tabBarStyle: {
          height: 60,
          borderTopColor: palette.border,
          backgroundColor: palette.surface,
        },
        tabBarActiveTintColor: palette.accent,
        tabBarInactiveTintColor: palette.secondary,
        tabBarLabelStyle: { fontSize: 14, fontWeight: '600' },
        tabBarShowLabel: true,
      }}
    >
      <Tabs.Screen name="index" options={{ title: 'Home', tabBarIcon: () => null }} />
      <Tabs.Screen name="students" options={{ title: 'Students', tabBarIcon: () => null }} />
      <Tabs.Screen name="schedule" options={{ title: 'Schedule', tabBarIcon: () => null }} />
      <Tabs.Screen name="payments" options={{ title: 'Payments', tabBarIcon: () => null }} />
      <Tabs.Screen name="homework" options={{ href: null }} />
      <Tabs.Screen name="syllabus" options={{ href: null }} />
      <Tabs.Screen name="exams" options={{ href: null }} />
      <Tabs.Screen name="progress" options={{ href: null }} />
      <Tabs.Screen name="finance-report" options={{ href: null }} />
      <Tabs.Screen name="more" options={{ title: 'More', tabBarIcon: () => null }} />
    </Tabs>
  );
}

export default function WorkspaceLayout() {
  const [retry, setRetry] = useState(0);
  const access = useWorkspaceAccess(retry);

  if (access.state === 'onboarding') return <Redirect href="/sign-in" />;
  if (access.state !== 'ready') {
    return (
      <View className="flex-1 items-center justify-center bg-flow-bg p-5">
        {access.state === 'loading' ? (
          <Text accessibilityLiveRegion="polite" className="text-flow-secondary">
            Checking workspace access…
          </Text>
        ) : (
          <View className="w-full max-w-sm gap-4">
            <Text accessibilityRole="alert" className="text-base leading-6 text-flow-text">
              TutorFlow could not verify access to your workspace. Check your connection and try
              again.
            </Text>
            <MainButton label="Check again" onPress={() => setRetry((previous) => previous + 1)} />
          </View>
        )}
      </View>
    );
  }
  return (
    <WorkspaceContext.Provider value={access}>
      <WorkspaceAppearance key={access.tutorId} tutorId={access.tutorId}>
        <ReminderSession />
        <WorkspaceLock key={access.tutorId}>
          <View className="flex-1">
            <AcademicSyncSession />
            <SchedulingSyncSession />
            <BillingSyncSession />
            <WorkspaceTabs />
          </View>
        </WorkspaceLock>
      </WorkspaceAppearance>
    </WorkspaceContext.Provider>
  );
}

export function ErrorBoundary({ retry }: ErrorBoundaryProps) {
  return (
    <View className="flex-1 justify-center gap-4 bg-flow-bg p-6">
      <Text accessibilityRole="alert" className="text-base text-flow-text">
        TutorFlow could not open the workspace. Your account and saved records have not been reset.
      </Text>
      <MainButton label="Retry workspace" onPress={() => void retry()} />
    </View>
  );
}

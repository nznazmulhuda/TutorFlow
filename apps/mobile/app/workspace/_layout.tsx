import { Redirect, Tabs, useRouter, type ErrorBoundaryProps } from 'expo-router';
import { useState } from 'react';
import { StatusBar, Text, View, type ColorValue } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Splash } from '../../src/ui/splash';
import { Icon, type IconName } from '../../src/workspace/icon';
import { WorkspaceLock } from '../../src/device/workspace-lock';
import {
  AcademicSyncSession,
  BillingSyncSession,
  SchedulingSyncSession,
} from '../../src/sync/academic-session';
import { ReminderSession } from '../../src/reminders/session';
import { MainButton, TextAction } from '../../src/auth/auth-controls';
import { WorkspaceContext, useWorkspaceAccess } from '../../src/workspace/access';
import { useAppearance, WorkspaceAppearance } from '../../src/workspace/appearance';
import { useTeacherDetails } from '../../src/workspace/teacher-details';

const tabIcon =
  (name: IconName) =>
  ({ color, focused }: { color: ColorValue; focused: boolean }) => (
    <View
      className="h-7 w-12 items-center justify-center rounded-full"
      style={{
        backgroundColor: focused && typeof color === 'string' ? color + '24' : 'transparent',
      }}
    >
      <Icon name={name} size={19} color={color} />
    </View>
  );

function WorkspaceTabs() {
  const { palette } = useAppearance();
  const { bottom } = useSafeAreaInsets();
  const reducedMotion = useReducedMotion();
  return (
    <>
      <StatusBar barStyle={palette.background === '#041514' ? 'light-content' : 'dark-content'} />
      <Tabs
        // Back from a More screen returns to where it was opened, not to Home.
        backBehavior="history"
        screenOptions={{
          headerShown: false,
          tabBarHideOnKeyboard: true,
          animation: reducedMotion ? 'none' : 'fade',
          sceneStyle: { backgroundColor: palette.background },
          tabBarStyle: {
            height: 64 + bottom,
            paddingTop: 5,
            paddingBottom: Math.max(bottom, 5),
            borderTopColor: palette.border,
            backgroundColor: palette.background,
          },
          tabBarActiveTintColor: palette.accent,
          tabBarInactiveTintColor: palette.secondary,
          tabBarLabelStyle: { fontSize: 11, fontWeight: '600' },
          tabBarShowLabel: true,
        }}
      >
        <Tabs.Screen name="index" options={{ title: 'Home', tabBarIcon: tabIcon('home') }} />
        <Tabs.Screen
          name="students"
          options={{ title: 'Students', tabBarIcon: tabIcon('students') }}
        />
        <Tabs.Screen
          name="schedule"
          options={{ title: 'Schedule', tabBarIcon: tabIcon('calendar') }}
        />
        <Tabs.Screen
          name="payments"
          options={{ title: 'Payments', tabBarIcon: tabIcon('wallet') }}
        />
        <Tabs.Screen name="batches" options={{ href: null }} />
        <Tabs.Screen name="profile" options={{ href: null }} />
        <Tabs.Screen name="homework" options={{ href: null }} />
        <Tabs.Screen name="syllabus" options={{ href: null }} />
        <Tabs.Screen name="exams" options={{ href: null }} />
        <Tabs.Screen name="progress" options={{ href: null }} />
        <Tabs.Screen name="finance-report" options={{ href: null }} />
        <Tabs.Screen name="notifications" options={{ href: null }} />
        <Tabs.Screen name="expenses" options={{ href: null }} />
        <Tabs.Screen name="more" options={{ title: 'More', tabBarIcon: tabIcon('more') }} />
      </Tabs>
    </>
  );
}

export default function WorkspaceLayout() {
  const [retry, setRetry] = useState(0);
  const access = useWorkspaceAccess(retry);
  const router = useRouter();
  const teacher = useTeacherDetails(access.state === 'ready' ? access.tutorId : '');

  if (access.state === 'onboarding') return <Redirect href="/sign-in" />;
  if (access.state === 'loading') return <Splash />;
  if (access.state !== 'ready') {
    return (
      <View className="flex-1 items-center justify-center bg-flow-bg p-5">
        <View className="w-full max-w-sm gap-4">
          <Text accessibilityRole="alert" className="text-base leading-6 text-flow-text">
            TutorFlow could not verify access to your workspace. Check your connection and try
            again.
          </Text>
          <MainButton label="Check again" onPress={() => setRetry((previous) => previous + 1)} />
          <TextAction label="Account and sign out" onPress={() => router.push('/sign-in')} />
        </View>
      </View>
    );
  }
  return (
    <WorkspaceContext.Provider
      value={{
        ...access,
        profile: {
          ...access.profile,
          displayName: teacher.details.name || access.profile.displayName,
        },
        details: teacher.details,
        saveDetails: teacher.save,
      }}
    >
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

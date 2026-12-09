import AsyncStorage from '@react-native-async-storage/async-storage';
import * as BackgroundTask from 'expo-background-task';
import { getNetworkStateAsync } from 'expo-network';
import * as TaskManager from 'expo-task-manager';
import { AppState, Platform } from 'react-native';
import { openAppAuth } from '../auth/session';
import { openStudentStore } from '../students/store';
import { getSavedProfile } from '../workspace/offline-profile';
import { createSyncTransport } from './transport';

const taskName = 'tutorflow.background-student-sync-v1';
const marker = 'tutorflow.background-student-sync.account-v1';
const configOptIn = process.env.EXPO_PUBLIC_TUTORFLOW_SYNC_ENABLED === '1';
const origin = process.env.EXPO_PUBLIC_TUTORFLOW_API_ORIGIN;

export const backgroundSyncSupported = Platform.OS === 'android' && configOptIn;
const identity = (projectId: string, uid: string) => JSON.stringify([projectId, uid]);

if (Platform.OS === 'android' && !TaskManager.isTaskDefined(taskName)) {
  TaskManager.defineTask(taskName, async () => {
    const success = BackgroundTask.BackgroundTaskResult.Success;
    if (!backgroundSyncSupported || AppState.currentState === 'active') return success;
    let timeout: ReturnType<typeof setTimeout> | undefined;
    try {
      const allowed = await AsyncStorage.getItem(marker);
      if (!allowed) return success;
      const network = await getNetworkStateAsync();
      if (network.isConnected === false || network.isInternetReachable === false) return success;
      const session = openAppAuth();
      const user = await session?.getVerifiedUser();
      if (!session?.projectId || !user || allowed !== identity(session.projectId, user.uid))
        return success;
      if (!(await getSavedProfile(session.projectId, user.uid))) return success;

      const deadline = new AbortController();
      timeout = setTimeout(() => deadline.abort(), 20_000);
      const transport = createSyncTransport(
        origin,
        async (refresh) => {
          if ((await AsyncStorage.getItem(marker)) !== allowed)
            throw new Error('Background sync was turned off.');
          return user.getIdToken(refresh);
        },
        deadline.signal,
      );
      if (!transport) return BackgroundTask.BackgroundTaskResult.Failed;
      const store = await openStudentStore(user.uid);
      // Shared store de-duplicates overlapping sync attempts and only exposes the
      // existing student/guardian collections. Other records remain local.
      await store.synchronize(transport);
      return success;
    } catch {
      return BackgroundTask.BackgroundTaskResult.Failed;
    } finally {
      if (timeout) clearTimeout(timeout);
    }
  });
}

export async function getBackgroundSyncEnabled(tutorId: string) {
  if (!backgroundSyncSupported) return false;
  const project = process.env.EXPO_PUBLIC_FIREBASE_PROJECT_ID;
  return (
    !!project &&
    (await AsyncStorage.getItem(marker)) === identity(project, tutorId) &&
    (await TaskManager.isTaskRegisteredAsync(taskName))
  );
}

export async function setBackgroundSyncEnabled(tutorId: string, enabled: boolean) {
  if (Platform.OS !== 'android') return;
  if (!enabled) {
    // Revoke the worker's account authorization before asking the OS to stop it.
    await AsyncStorage.removeItem(marker);
    if (await TaskManager.isTaskRegisteredAsync(taskName))
      await BackgroundTask.unregisterTaskAsync(taskName);
    return;
  }
  if (!backgroundSyncSupported)
    throw new Error('Student cloud sync is not enabled in this test build.');
  if ((await BackgroundTask.getStatusAsync()) !== BackgroundTask.BackgroundTaskStatus.Available) {
    throw new Error('Android did not make background tasks available.');
  }
  const runtime = openAppAuth();
  const user = await runtime?.getVerifiedUser();
  if (
    !runtime?.projectId ||
    user?.uid !== tutorId ||
    !(await getSavedProfile(runtime.projectId, tutorId))
  ) {
    throw new Error('Sign in online before enabling background sync.');
  }
  if (!(await TaskManager.isTaskRegisteredAsync(taskName))) {
    await BackgroundTask.registerTaskAsync(taskName, { minimumInterval: 30 });
  }
  await AsyncStorage.setItem(marker, identity(runtime.projectId, tutorId));
}

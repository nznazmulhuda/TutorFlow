import AsyncStorage from '@react-native-async-storage/async-storage';
import type { TutorProfile } from '@tutorflow/validation';
import { readProfileSnapshot } from './profile-snapshot';

function keyFor(projectId: string, tutorId: string) {
  return (
    'tutorflow.offline-profile-v1:' +
    encodeURIComponent(projectId) +
    ':' +
    encodeURIComponent(tutorId)
  );
}

export async function getSavedProfile(projectId: string, tutorId: string) {
  return readProfileSnapshot(await AsyncStorage.getItem(keyFor(projectId, tutorId)));
}

export async function saveVerifiedProfile(
  projectId: string,
  tutorId: string,
  profile: TutorProfile,
) {
  await AsyncStorage.setItem(
    keyFor(projectId, tutorId),
    JSON.stringify({ checkedAt: Date.now(), profile }),
  );
}

export async function clearSavedProfile(projectId: string, tutorId: string) {
  await AsyncStorage.removeItem(keyFor(projectId, tutorId));
}

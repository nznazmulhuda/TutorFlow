import type { FirebaseOptions } from 'firebase/app';

export function resolvePublicFirebaseOptions(
  input: Pick<FirebaseOptions, 'apiKey' | 'authDomain' | 'projectId' | 'appId'>,
): FirebaseOptions | null {
  const apiKey = input.apiKey?.trim();
  const authDomain = input.authDomain?.trim();
  const projectId = input.projectId?.trim();
  const appId = input.appId?.trim();
  if (!apiKey || !authDomain || !projectId || !appId) return null;
  return { apiKey, authDomain, projectId, appId };
}

export function readPublicFirebaseOptions() {
  // Expo inlines public variables only when referenced with dot notation.
  return resolvePublicFirebaseOptions({
    apiKey: process.env.EXPO_PUBLIC_FIREBASE_API_KEY,
    authDomain: process.env.EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN,
    projectId: process.env.EXPO_PUBLIC_FIREBASE_PROJECT_ID,
    appId: process.env.EXPO_PUBLIC_FIREBASE_APP_ID,
  });
}

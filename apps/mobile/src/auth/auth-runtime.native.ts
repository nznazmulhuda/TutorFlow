import AsyncStorage from '@react-native-async-storage/async-storage';
import type { FirebaseApp } from 'firebase/app';
import * as authSdk from 'firebase/auth';
import type { Auth, Persistence } from 'firebase/auth';

const initialized = new Map<FirebaseApp, Auth>();
export const temporaryPersistence = authSdk.inMemoryPersistence;

export function savedPersistence(): Persistence {
  // Firebase's Metro native export provides the function. Its shared typings
  // do not expose it because the web build has no React Native persistence.
  const sdk = authSdk as typeof authSdk & {
    getReactNativePersistence?: (storage: typeof AsyncStorage) => Persistence;
  };
  if (!sdk.getReactNativePersistence) throw new Error('Android session storage is unavailable.');
  return sdk.getReactNativePersistence(AsyncStorage);
}

export function getPlatformAuth(app: FirebaseApp): Auth {
  const cached = initialized.get(app);
  if (cached) return cached;
  const auth = authSdk.initializeAuth(app, { persistence: savedPersistence() });
  initialized.set(app, auth);
  return auth;
}

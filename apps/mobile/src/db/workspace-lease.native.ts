import { CryptoDigestAlgorithm, digestStringAsync } from 'expo-crypto';

export async function withWorkspaceLease<T>(
  tutorId: string,
  open: (name: string) => T,
): Promise<T> {
  const project = process.env.EXPO_PUBLIC_FIREBASE_PROJECT_ID;
  if (!project || !tutorId)
    throw new Error('Could not identify protected Android storage for this account.');
  const hash = await digestStringAsync(
    CryptoDigestAlgorithm.SHA256,
    JSON.stringify([project, tutorId]),
  );
  return open('tutorflow-native-v1-' + hash);
}

export async function withWorkspaceLease<T>(
  tutorId: string,
  open: (name: string) => T,
): Promise<T> {
  const project = process.env.EXPO_PUBLIC_FIREBASE_PROJECT_ID;
  // Firebase Email/Password UIDs are filename-safe. Reject rather than normalize
  // unexpected values: changing a UID could make two accounts share one database.
  if (!project || !/^[a-z0-9-]{1,64}$/.test(project) || !/^[A-Za-z0-9_-]{1,128}$/.test(tutorId)) {
    throw new Error('Could not identify protected Android storage for this account.');
  }
  return open('tutorflow-native-v1-' + project.length + '-' + project + '-' + tutorId);
}

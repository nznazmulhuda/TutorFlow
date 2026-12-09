import { randomUUID } from 'expo-crypto';
import { cacheDirectory, makeDirectoryAsync, writeAsStringAsync } from 'expo-file-system/legacy';
import { isAvailableAsync, shareAsync } from 'expo-sharing';

export async function downloadLocalFile(filename: string, contents: string, type: string) {
  if (!/^[A-Za-z0-9_-]{1,120}\.(csv|txt)$/.test(filename) || !(await isAvailableAsync())) {
    throw new Error('The Android share sheet is unavailable.');
  }
  // The document stays in the app cache until the tutor explicitly chooses a share destination.
  if (!cacheDirectory) throw new Error('Local Android cache is unavailable.');
  const dir = cacheDirectory + 'tutorflow-export-' + randomUUID() + '/';
  await makeDirectoryAsync(dir);
  await writeAsStringAsync(dir + filename, contents);
  await shareAsync(dir + filename, { mimeType: type.split(';')[0] });
}

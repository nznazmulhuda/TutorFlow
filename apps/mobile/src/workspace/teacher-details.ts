import AsyncStorage from '@react-native-async-storage/async-storage';
import { useCallback, useEffect, useState } from 'react';
import { openStudentStore } from '../students/store';

export const teacherFields = [
  ['name', 'Name'],
  ['phone', 'Phone'],
  ['subjects', 'Subjects you teach'],
  ['qualification', 'Qualification'],
  ['institution', 'Institution'],
  ['address', 'Address'],
] as const;
export type TeacherDetails = Partial<Record<(typeof teacherFields)[number][0], string>>;

/** The teacher's own profile. It syncs with the batches of the same account. */
export function useTeacherDetails(tutorId: string) {
  const [details, setDetails] = useState<TeacherDetails>({});
  useEffect(() => {
    let active = true;
    let unlisten: (() => void) | undefined;
    setDetails({});
    if (!tutorId) return;
    const oldKey = 'tutorflow.teacher.' + tutorId;
    void (async () => {
      const store = await openStudentStore(tutorId);
      const load = async () => {
        const saved = await store.readTeacher();
        if (active && saved) setDetails(saved);
      };
      // Earlier builds kept the profile outside the synced records.
      const old = await AsyncStorage.getItem(oldKey);
      if (old) {
        if (!(await store.readTeacher()))
          await store.saveTeacher(JSON.parse(old) as TeacherDetails);
        await AsyncStorage.removeItem(oldKey);
      }
      await load();
      if (active) unlisten = store.onRemoteChange(() => void load().catch(() => {}));
    })().catch(() => {});
    return () => {
      active = false;
      unlisten?.();
    };
  }, [tutorId]);
  const save = useCallback(
    async (next: TeacherDetails) => {
      const clean = Object.fromEntries(
        Object.entries(next).map(([name, value]) => [name, value.trim().slice(0, 200)]),
      ) as TeacherDetails;
      await (await openStudentStore(tutorId)).saveTeacher(clean);
      setDetails(clean);
    },
    [tutorId],
  );
  return { details, save };
}

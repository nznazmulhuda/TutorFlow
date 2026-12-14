import AsyncStorage from '@react-native-async-storage/async-storage';
import { useCallback, useEffect, useState } from 'react';

export const teacherFields = [
  ['name', 'Name'],
  ['phone', 'Phone'],
  ['subjects', 'Subjects you teach'],
  ['qualification', 'Qualification'],
  ['institution', 'Institution'],
  ['address', 'Address'],
] as const;
export type TeacherDetails = Partial<Record<(typeof teacherFields)[number][0], string>>;

/** The teacher's own profile, kept on this device for each account. */
export function useTeacherDetails(tutorId: string) {
  const [details, setDetails] = useState<TeacherDetails>({});
  const key = 'tutorflow.teacher.' + tutorId;
  useEffect(() => {
    let active = true;
    setDetails({});
    if (tutorId)
      void AsyncStorage.getItem(key).then((saved) => {
        if (active && saved) setDetails(JSON.parse(saved) as TeacherDetails);
      });
    return () => {
      active = false;
    };
  }, [key, tutorId]);
  const save = useCallback(
    async (next: TeacherDetails) => {
      const clean = Object.fromEntries(
        Object.entries(next).map(([name, value]) => [name, value.trim().slice(0, 200)]),
      ) as TeacherDetails;
      await AsyncStorage.setItem(key, JSON.stringify(clean));
      setDetails(clean);
    },
    [key],
  );
  return { details, save };
}

import { useEffect, useState } from 'react';
import { openStudentStore } from '../students/store';

/** Grows whenever synced records arrive, so a screen can list it as a reload reason. */
export function useRemoteRevision(tutorId: string) {
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    let active = true;
    let unlisten: (() => void) | undefined;
    void openStudentStore(tutorId)
      .then((store) => {
        if (active) unlisten = store.onRemoteChange(() => setRevision((value) => value + 1));
      })
      .catch(() => {});
    return () => {
      active = false;
      unlisten?.();
    };
  }, [tutorId]);
  return revision;
}

import type { TutorProfile } from '@tutorflow/validation';
import type { User } from 'firebase/auth';
import { createContext, useContext, useEffect, useState } from 'react';
import { Platform } from 'react-native';
import { makeProfileClient } from '../auth/profile-client';
import { openWebAuth } from '../auth/web-session';

type Access =
  | { state: 'loading' }
  | { state: 'unavailable' }
  | { state: 'onboarding' }
  | { state: 'ready'; tutorId: string; profile: TutorProfile; signOut: () => Promise<void> };

type ReadyAccess = Extract<Access, { state: 'ready' }>;
export const WorkspaceContext = createContext<ReadyAccess | null>(null);

export function useWorkspace() {
  const access = useContext(WorkspaceContext);
  if (!access) throw new Error('The workspace route is not ready.');
  return access;
}

export function useWorkspaceAccess(retry: number): Access {
  const [access, setAccess] = useState<Access>({ state: 'loading' });
  useEffect(() => {
    if (Platform.OS !== 'web') return;
    let disposed = false;
    let verification: AbortController | undefined;
    let verifiedAccountId: string | undefined;

    function update(next: Access) {
      if (!disposed) setAccess(next);
    }

    try {
      const session = openWebAuth();
      if (!session) {
        update({ state: 'onboarding' });
        return;
      }

      const unsubscribe = session.subscribe((user: User | null) => {
        if (disposed) return;
        if (user?.emailVerified && verifiedAccountId === user.uid) return;
        verification?.abort();
        verifiedAccountId = undefined;
        if (!user?.emailVerified) {
          update({ state: 'onboarding' });
          return;
        }

        const client = makeProfileClient(process.env.EXPO_PUBLIC_TUTORFLOW_API_ORIGIN, (refresh) =>
          user.getIdToken(refresh),
        );
        if (!client) {
          update({ state: 'unavailable' });
          return;
        }
        const request = new AbortController();
        verification = request;
        // Avoid refetching for routine token refreshes, while revoking UI state immediately on sign-out.
        verifiedAccountId = user.uid;
        update({ state: 'loading' });
        void client.load(request.signal).then(
          (profile) => {
            if (request.signal.aborted) return;
            update(
              profile
                ? { state: 'ready', tutorId: user.uid, profile, signOut: session.signOut }
                : { state: 'onboarding' },
            );
          },
          () => {
            if (!request.signal.aborted) update({ state: 'unavailable' });
          },
        );
      });
      return () => {
        disposed = true;
        verification?.abort();
        unsubscribe();
      };
    } catch {
      update({ state: 'unavailable' });
    }
  }, [retry]);
  return access;
}

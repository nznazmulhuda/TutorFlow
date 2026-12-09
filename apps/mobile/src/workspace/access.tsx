import type { TutorProfile } from '@tutorflow/validation';
import type { User } from 'firebase/auth';
import { createContext, useContext, useEffect, useState } from 'react';
import {
  makeProfileClient,
  ProfileNetworkError,
  ProfileServiceError,
} from '../auth/profile-client';
import { openAppAuth } from '../auth/session';
import { setBackgroundSyncEnabled } from '../sync/background';
import { isDefinitelyOffline } from '../sync/connectivity';
import { clearLocalReminders } from '../reminders/service';
import { checkAborted } from './abort';
import { clearSavedProfile, getSavedProfile, saveVerifiedProfile } from './offline-profile';

type Access =
  | { state: 'loading' }
  | { state: 'unavailable' }
  | { state: 'onboarding' }
  | {
      state: 'ready';
      tutorId: string;
      profile: TutorProfile;
      offline: boolean;
      getIdToken: (refresh?: boolean) => Promise<string>;
      signOut: () => Promise<void>;
    };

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
    let disposed = false;
    let verification: AbortController | undefined;
    let verifiedAccountId: string | undefined;

    function update(next: Access) {
      if (!disposed) setAccess(next);
    }

    try {
      const session = openAppAuth();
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
        if (!session.projectId || !client) {
          update({ state: 'unavailable' });
          return;
        }
        const request = new AbortController();
        verification = request;
        // Token refresh for the same account does not reopen the database.
        verifiedAccountId = user.uid;
        update({ state: 'loading' });
        void (async () => {
          let offline = await isDefinitelyOffline();
          checkAborted(request.signal);
          let profile: TutorProfile | null;
          try {
            profile = offline
              ? await getSavedProfile(session.projectId, user.uid)
              : await client.load(request.signal);
          } catch (error) {
            if (!(error instanceof ProfileNetworkError)) throw error;
            checkAborted(request.signal);
            offline = true;
            profile = await getSavedProfile(session.projectId, user.uid);
          }
          if (request.signal.aborted) return;
          if (!profile) {
            if (!offline) void clearSavedProfile(session.projectId, user.uid).catch(() => {});
            update({ state: offline ? 'unavailable' : 'onboarding' });
            return;
          }
          if (!offline)
            await saveVerifiedProfile(session.projectId, user.uid, profile).catch(() => {});
          if (request.signal.aborted) return;
          update({
            state: 'ready',
            tutorId: user.uid,
            profile,
            offline,
            getIdToken(refresh) {
              checkAborted(request.signal);
              return user.getIdToken(refresh);
            },
            async signOut() {
              await setBackgroundSyncEnabled(user.uid, false).catch(() => {});
              await session.signOut();
              await clearLocalReminders(user.uid).catch(() => {});
              await clearSavedProfile(session.projectId, user.uid).catch(() => {});
            },
          });
        })().catch((error: unknown) => {
          if (request.signal.aborted) return;
          if (
            error instanceof ProfileServiceError &&
            (error.status === 401 || error.status === 403)
          ) {
            void clearSavedProfile(session.projectId, user.uid).catch(() => {});
          }
          if (!request.signal.aborted) update({ state: 'unavailable' });
        });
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

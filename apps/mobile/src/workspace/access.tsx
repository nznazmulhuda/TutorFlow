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
import type { TeacherDetails } from './teacher-details';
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

type ReadyAccess = Extract<Access, { state: 'ready' }> & {
  details: TeacherDetails;
  saveDetails: (next: TeacherDetails) => Promise<void>;
};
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
        const ready = (profile: TutorProfile, offline: boolean): Access => ({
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
        let saved: TutorProfile | null = null;
        void (async () => {
          // A profile this phone already verified opens the app at once; the server
          // check below then runs behind it.
          saved = await getSavedProfile(session.projectId, user.uid).catch(() => null);
          checkAborted(request.signal);
          if (saved) update(ready(saved, false));
          let offline = await isDefinitelyOffline();
          checkAborted(request.signal);
          let profile = saved;
          if (!offline) {
            try {
              profile = await client.load(request.signal);
            } catch (error) {
              if (!(error instanceof ProfileNetworkError)) throw error;
              offline = true;
            }
          }
          checkAborted(request.signal);
          if (!profile) {
            if (!offline) void clearSavedProfile(session.projectId, user.uid).catch(() => {});
            update({ state: offline ? 'unavailable' : 'onboarding' });
            return;
          }
          if (!offline)
            await saveVerifiedProfile(session.projectId, user.uid, profile).catch(() => {});
          if (request.signal.aborted) return;
          update(ready(profile, offline));
        })().catch((error: unknown) => {
          if (request.signal.aborted) return;
          const refused =
            error instanceof ProfileServiceError && (error.status === 401 || error.status === 403);
          if (refused) void clearSavedProfile(session.projectId, user.uid).catch(() => {});
          // A server fault keeps the saved workspace open; a refused account does not.
          if (refused || !saved) update({ state: 'unavailable' });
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

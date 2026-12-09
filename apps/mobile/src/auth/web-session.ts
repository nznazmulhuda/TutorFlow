import { getApps, initializeApp } from 'firebase/app';
import {
  browserLocalPersistence,
  browserSessionPersistence,
  createUserWithEmailAndPassword,
  getAuth,
  onIdTokenChanged,
  reload,
  sendEmailVerification,
  sendPasswordResetEmail,
  setPersistence,
  signInWithEmailAndPassword,
  signOut,
} from 'firebase/auth';
import type { User } from 'firebase/auth';
import { readPublicFirebaseOptions } from './config';

const appName = 'tutorflow-web-auth';

export function openWebAuth() {
  const options = readPublicFirebaseOptions();
  if (!options) return null;
  const app =
    getApps().find((candidate) => candidate.name === appName) ?? initializeApp(options, appName);
  const auth = getAuth(app);

  return {
    projectId: app.options.projectId ?? '',
    subscribe: (listener: (user: User | null) => void) => onIdTokenChanged(auth, listener),
    async signIn(email: string, password: string, rememberOnDevice: boolean) {
      await setPersistence(
        auth,
        rememberOnDevice ? browserLocalPersistence : browserSessionPersistence,
      );
      await signInWithEmailAndPassword(auth, email.trim(), password);
    },
    async createAccount(email: string, password: string) {
      await setPersistence(auth, browserSessionPersistence);
      await createUserWithEmailAndPassword(auth, email.trim(), password);
      // Account creation and verification delivery are separate operations.
      // A delivery failure must not invite users to create the same account again.
    },
    async requestVerification() {
      if (!auth.currentUser) throw new Error('AUTH_REQUIRED');
      await sendEmailVerification(auth.currentUser);
    },
    async refreshVerification() {
      const user = auth.currentUser;
      if (!user) return false;
      await reload(user);
      if (!user.emailVerified || auth.currentUser !== user) return false;
      await user.getIdToken(true);
      return true;
    },
    async requestPasswordReset(email: string) {
      try {
        await sendPasswordResetEmail(auth, email.trim());
      } catch (error) {
        // Give the same UI result for an existing or a missing account.
        if (!(error instanceof Error && 'code' in error && error.code === 'auth/user-not-found')) {
          throw error;
        }
      }
    },
    signOut: () => signOut(auth),
  };
}

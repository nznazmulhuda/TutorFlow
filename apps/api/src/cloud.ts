import { neon } from '@neondatabase/serverless';
import { drizzle } from 'drizzle-orm/neon-http';
import { applicationDefault, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import type { VerifyIdToken } from './app.ts';

export function openCloudDatabase(databaseUrl: string) {
  return drizzle(neon(databaseUrl));
}

export function firebaseTokenVerifier(projectId: string): VerifyIdToken {
  // Initialization is lazy so health checks and offline fixtures need no credentials.
  return async (token) => {
    const name = 'tutorflow-admin:' + projectId;
    const app =
      getApps().find((candidate) => candidate.name === name) ??
      initializeApp({ credential: applicationDefault(), projectId }, name);

    const { uid, email_verified } = await getAuth(app).verifyIdToken(token, true);
    return { uid, emailVerified: email_verified === true };
  };
}

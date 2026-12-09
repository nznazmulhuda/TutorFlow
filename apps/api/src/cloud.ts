import { neon, Pool } from '@neondatabase/serverless';
import { drizzle } from 'drizzle-orm/neon-http';
import { drizzle as drizzleTransactional } from 'drizzle-orm/neon-serverless';
import type { SyncConnection } from './sync/repository.ts';
import { applicationDefault, cert, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import type { VerifyIdToken } from './app.ts';
import { parseHostedFirebaseServiceAccount } from './firebase-credentials.ts';

export function openCloudDatabase(databaseUrl: string) {
  return drizzle(neon(databaseUrl));
}

export function firebaseTokenVerifier(projectId: string, hostedJson?: string): VerifyIdToken {
  // Initialization is lazy so health checks and offline fixtures need no credentials.
  return async (token) => {
    const name = 'tutorflow-admin:' + projectId;
    const app =
      getApps().find((candidate) => candidate.name === name) ??
      initializeApp(
        {
          credential:
            hostedJson === undefined
              ? applicationDefault()
              : cert(parseHostedFirebaseServiceAccount(hostedJson, projectId)),
          projectId,
        },
        name,
      );

    const { uid, email_verified } = await getAuth(app).verifyIdToken(token, true);
    return { uid, emailVerified: email_verified === true };
  };
}

export function openCloudSync(
  databaseUrl: string,
): SyncConnection & { close: () => Promise<void> } {
  const pool = new Pool({ connectionString: databaseUrl, max: 2, connectionTimeoutMillis: 8_000 });
  const connection = drizzleTransactional(pool);
  return {
    transaction: (work) => connection.transaction((tx) => work((query) => tx.execute(query))),
    close: () => pool.end(),
  };
}

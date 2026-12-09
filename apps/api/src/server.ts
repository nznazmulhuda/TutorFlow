import { createServer } from './app.ts';
import { firebaseTokenVerifier, openCloudDatabase } from './cloud.ts';

import { tutorProfileRepository } from './db/profile.ts';

export { createServer };

const projectId = process.env.FIREBASE_PROJECT_ID?.trim();
const databaseUrl = process.env.DATABASE_URL?.trim();
const db = projectId && databaseUrl ? openCloudDatabase(databaseUrl) : undefined;
const server = createServer({
  browserOrigin: process.env.BROWSER_ORIGIN,
  profiles: db ? tutorProfileRepository((query) => db.execute(query)) : undefined,
  verifyIdToken: projectId ? firebaseTokenVerifier(projectId) : undefined,
});

if (import.meta.main) {
  const port = Number(process.env.PORT ?? 4100);
  await server.listen({ host: '127.0.0.1', port });
}

export default server;

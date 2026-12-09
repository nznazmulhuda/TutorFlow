import { createServer } from './app.ts';
import { firebaseTokenVerifier } from './cloud.ts';

export { createServer };

const projectId = process.env.FIREBASE_PROJECT_ID?.trim();
const server = createServer({
  verifyIdToken: projectId ? firebaseTokenVerifier(projectId) : undefined,
});

if (import.meta.main) {
  const port = Number(process.env.PORT ?? 4100);
  await server.listen({ host: '127.0.0.1', port });
}

export default server;

import Fastify from 'fastify';

export type VerifyIdToken = (token: string) => Promise<{ uid: string }>;

const rejectedVerificationCodes = new Set([
  'auth/argument-error',
  'auth/invalid-argument',
  'auth/invalid-id-token',
  'auth/id-token-expired',
  'auth/id-token-revoked',
  'auth/user-disabled',
  'auth/user-not-found',
]);

function errorCode(error: unknown) {
  return typeof error === 'object' && error !== null && 'code' in error ? error.code : null;
}

export function createServer({ verifyIdToken }: { verifyIdToken?: VerifyIdToken } = {}) {
  const server = Fastify({ logger: false, bodyLimit: 64 * 1024 });

  server.get('/api/v1/health', async () => ({ status: 'ok', service: 'tutorflow-api' }));

  server.get('/api/v1/auth/session', async (request, reply) => {
    reply.header('Cache-Control', 'no-store');
    const token = /^Bearer ([A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)$/i.exec(
      request.headers.authorization ?? '',
    )?.[1];

    if (!token || token.length > 8192) {
      return reply.code(401).header('WWW-Authenticate', 'Bearer').send({ error: 'AUTH_REQUIRED' });
    }
    if (!verifyIdToken) {
      return reply.code(503).send({ error: 'AUTH_UNAVAILABLE' });
    }

    try {
      const { uid } = await verifyIdToken(token);
      return { uid };
    } catch (error) {
      const code = errorCode(error);
      if (typeof code === 'string' && rejectedVerificationCodes.has(code)) {
        return reply
          .code(401)
          .header('WWW-Authenticate', 'Bearer')
          .send({ error: 'INVALID_SESSION' });
      }
      return reply.code(503).send({ error: 'AUTH_UNAVAILABLE' });
    }
  });

  return server;
}

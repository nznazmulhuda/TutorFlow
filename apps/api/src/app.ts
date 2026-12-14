import Fastify from 'fastify';
import type { FastifyReply, FastifyRequest } from 'fastify';
import type { TutorProfileRepository } from './db/profile.ts';
import { parseBrowserOrigin } from './routes/profile-cors.ts';
import type { SyncRepository } from './sync/repository.ts';
import { registerAcademicSync } from './routes/academic-sync.ts';
import type { AcademicSyncRepository } from './sync/academic-repository.ts';
import { registerSchedulingSync, type SchedulingRepository } from './routes/scheduling-sync.ts';
import { registerSync } from './routes/sync.ts';
import { registerTutorProfile } from './routes/tutor-profile.ts';

import { registerBillingSync, type BillingRepository } from './routes/billing-sync.ts';
import { registerWorkspaceSync, type WorkspaceRepository } from './routes/workspace-sync.ts';

export type VerifyIdToken = (token: string) => Promise<{ uid: string; emailVerified?: boolean }>;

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

export function createServer({
  verifyIdToken,
  profiles,
  browserOrigin,
  sync,
  academicSync,
  schedulingSync,
  billingSync,
  workspaceSync,
}: {
  verifyIdToken?: VerifyIdToken;
  profiles?: TutorProfileRepository;
  browserOrigin?: string;
  sync?: SyncRepository;
  academicSync?: AcademicSyncRepository;
  schedulingSync?: SchedulingRepository;
  billingSync?: BillingRepository;
  workspaceSync?: WorkspaceRepository;
} = {}) {
  const server = Fastify({ logger: false, bodyLimit: 64 * 1024 });

  server.get('/api/v1/health', async () => ({
    status: 'ok',
    service: 'tutorflow-api',
    // Lets a build check that the server accepts every record type before it turns sync on.
    sync: !!(sync && academicSync && schedulingSync && billingSync && workspaceSync),
  }));

  async function authenticate(request: FastifyRequest, reply: FastifyReply) {
    reply.header('Cache-Control', 'no-store');
    const token = /^Bearer ([A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)$/i.exec(
      request.headers.authorization ?? '',
    )?.[1];

    if (!token || token.length > 8192) {
      reply.code(401).header('WWW-Authenticate', 'Bearer').send({ error: 'AUTH_REQUIRED' });
      return null;
    }
    if (!verifyIdToken) {
      reply.code(503).send({ error: 'AUTH_UNAVAILABLE' });
      return null;
    }

    try {
      return await verifyIdToken(token);
    } catch (error) {
      const code = errorCode(error);
      if (typeof code === 'string' && rejectedVerificationCodes.has(code)) {
        reply.code(401).header('WWW-Authenticate', 'Bearer').send({ error: 'INVALID_SESSION' });
        return null;
      }
      reply.code(503).send({ error: 'AUTH_UNAVAILABLE' });
      return null;
    }
  }

  server.get('/api/v1/auth/session', async (request, reply) => {
    const identity = await authenticate(request, reply);
    return identity ? { uid: identity.uid } : reply;
  });
  const origin = parseBrowserOrigin(browserOrigin);
  registerTutorProfile(server, authenticate, profiles, origin);
  registerSync(server, authenticate, sync, origin);
  registerAcademicSync(server, authenticate, academicSync, origin);
  registerSchedulingSync(server, authenticate, schedulingSync, origin);
  registerBillingSync(server, authenticate, billingSync, origin);
  registerWorkspaceSync(server, authenticate, workspaceSync, origin);

  return server;
}

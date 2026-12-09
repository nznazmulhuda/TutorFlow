import { syncPullQuery, syncPushInput } from '@tutorflow/validation';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { SyncConflict, type SyncRepository } from '../sync/repository.ts';

type Authenticate = (
  request: FastifyRequest,
  reply: FastifyReply,
) => Promise<{ uid: string; emailVerified?: boolean } | null>;

function postgresCode(error: unknown, depth = 0): string | null {
  if (depth > 3 || typeof error !== 'object' || error === null) return null;
  if ('code' in error && typeof error.code === 'string') return error.code;
  return 'cause' in error ? postgresCode(error.cause, depth + 1) : null;
}

export function registerSync(
  server: FastifyInstance,
  auth: Authenticate,
  repository?: SyncRepository,
) {
  async function context(request: FastifyRequest, reply: FastifyReply) {
    const identity = await auth(request, reply);
    if (!identity) return null;
    if (!identity.emailVerified) {
      reply.code(403).send({ error: 'EMAIL_VERIFICATION_REQUIRED' });
      return null;
    }
    if (!repository) {
      reply.code(503).send({ error: 'SYNC_UNAVAILABLE' });
      return null;
    }
    return { tutor: identity.uid, repository };
  }

  server.get('/api/v1/sync/pull', async (request, reply) => {
    const scoped = await context(request, reply);
    if (!scoped) return reply;
    const parsed = syncPullQuery.safeParse(request.query);
    if (!parsed.success) return reply.code(400).send({ error: 'SYNC_INPUT_INVALID' });
    try {
      return await scoped.repository.pull(
        scoped.tutor,
        parsed.data.lastPulledAt ?? 0,
        parsed.data.migration?.tables,
      );
    } catch (error) {
      if (error instanceof SyncConflict) return reply.code(409).send({ error: 'SYNC_CONFLICT' });
      return reply.code(503).send({ error: 'SYNC_UNAVAILABLE' });
    }
  });

  server.post('/api/v1/sync/push', async (request, reply) => {
    const scoped = await context(request, reply);
    if (!scoped) return reply;
    const parsed = syncPushInput.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: 'SYNC_INPUT_INVALID' });
    try {
      await scoped.repository.push(scoped.tutor, parsed.data);
      return reply.code(204).send();
    } catch (error) {
      if (error instanceof SyncConflict || ['23503', '23505'].includes(postgresCode(error) ?? '')) {
        return reply.code(409).send({ error: 'SYNC_CONFLICT' });
      }
      return reply.code(503).send({ error: 'SYNC_UNAVAILABLE' });
    }
  });
}

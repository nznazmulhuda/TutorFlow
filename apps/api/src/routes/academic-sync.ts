import {
  academicPushBytes,
  academicCollection,
  academicPullQuery,
  parseAcademicPush,
} from '@tutorflow/validation';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { AcademicSyncRepository } from '../sync/academic-repository.ts';
import { SyncConflict } from '../sync/repository.ts';
import { createRouteCors } from './profile-cors.ts';

type Authenticate = (
  request: FastifyRequest,
  reply: FastifyReply,
) => Promise<{ uid: string; emailVerified?: boolean } | null>;

function isConflict(error: unknown, depth = 0): boolean {
  if (error instanceof SyncConflict) return true;
  if (!error || typeof error !== 'object' || depth >= 4) return false;
  if ('code' in error && (error.code === '23503' || error.code === '23505')) return true;
  return 'cause' in error && isConflict(error.cause, depth + 1);
}

export function registerAcademicSync(
  server: FastifyInstance,
  auth: Authenticate,
  repo?: AcademicSyncRepository,
  browserOrigin?: string,
) {
  const base = '/api/v1/sync/academic/:collection';
  const pullCors = createRouteCors(browserOrigin, ['GET']);
  const pushCors = createRouteCors(browserOrigin, ['POST']);
  server.options(base + '/pull', (request, reply) => {
    pullCors(request, reply);
    return reply;
  });
  server.options(base + '/push', (request, reply) => {
    pushCors(request, reply);
    return reply;
  });
  async function context(request: FastifyRequest, reply: FastifyReply) {
    const identity = await auth(request, reply);
    if (!identity) return null;
    if (!identity.emailVerified) {
      reply.code(403).send({ error: 'EMAIL_VERIFICATION_REQUIRED' });
      return null;
    }
    if (!repo) {
      reply.code(503).send({ error: 'SYNC_UNAVAILABLE' });
      return null;
    }
    const name = academicCollection.safeParse(
      (request.params as { collection: string }).collection,
    );
    if (!name.success) {
      reply.code(404).send({ error: 'SYNC_COLLECTION_NOT_FOUND' });
      return null;
    }
    return { collection: name.data, uid: identity.uid, repo };
  }
  server.get(base + '/pull', async (request, reply) => {
    if (!pullCors(request, reply)) return reply;
    const scoped = await context(request, reply);
    if (!scoped) return reply;
    const input = academicPullQuery.safeParse(request.query);
    if (!input.success) return reply.code(400).send({ error: 'SYNC_INPUT_INVALID' });
    try {
      return await scoped.repo.pull(scoped.uid, scoped.collection, input.data.lastPulledAt ?? 0);
    } catch (error) {
      if (isConflict(error)) return reply.code(409).send({ error: 'SYNC_CONFLICT' });
      return reply.code(503).send({ error: 'SYNC_UNAVAILABLE' });
    }
  });
  server.post(base + '/push', { bodyLimit: academicPushBytes }, async (request, reply) => {
    if (!pushCors(request, reply)) return reply;
    const scoped = await context(request, reply);
    if (!scoped) return reply;
    const input = parseAcademicPush(scoped.collection, request.body);
    if (!input) return reply.code(400).send({ error: 'SYNC_INPUT_INVALID' });
    try {
      await scoped.repo.push(scoped.uid, scoped.collection, input);
      return reply.code(204).send();
    } catch (error) {
      if (isConflict(error)) return reply.code(409).send({ error: 'SYNC_CONFLICT' });
      return reply.code(503).send({ error: 'SYNC_UNAVAILABLE' });
    }
  });
}

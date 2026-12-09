import { atomicPushBytes, exceedsAtomicPushRows } from '@tutorflow/validation';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { SyncConflict } from '../sync/repository.ts';
import { createRouteCors } from './profile-cors.ts';

type Auth = (
  request: FastifyRequest,
  reply: FastifyReply,
) => Promise<{ uid: string; emailVerified?: boolean } | null>;

function rejectWrite(error: unknown, reply: FastifyReply, depth = 0): FastifyReply {
  if (error instanceof SyncConflict) return reply.code(409).send({ error: error.message });
  if (depth < 4 && error && typeof error === 'object') {
    if ('code' in error && (error.code === '23503' || error.code === '23505'))
      return reply.code(409).send({ error: 'SYNC_CONFLICT' });
    if ('cause' in error) return rejectWrite(error.cause, reply, depth + 1);
  }
  return reply.code(503).send({ error: 'SYNC_UNAVAILABLE' });
}

export function registerAuditedSync(
  server: FastifyInstance,
  authenticate: Auth,
  base: string,
  readCursor: (query: unknown) => number | null,
  validPush: (value: unknown) => unknown,
  repo?: {
    pull(tutor: string, after: number): Promise<unknown>;
    push(tutor: string, value: unknown): Promise<void>;
  },
  origin?: string,
) {
  const readCors = createRouteCors(origin, ['GET']);
  const writeCors = createRouteCors(origin, ['POST']);
  server.options(base + '/pull', (req, reply) => {
    readCors(req, reply);
    return reply;
  });
  server.options(base + '/push', (req, reply) => {
    writeCors(req, reply);
    return reply;
  });

  async function scope(req: FastifyRequest, reply: FastifyReply) {
    const identity = await authenticate(req, reply);
    if (!identity) return null;
    if (!identity.emailVerified) {
      reply.code(403).send({ error: 'EMAIL_VERIFICATION_REQUIRED' });
      return null;
    }
    if (!repo) {
      reply.code(503).send({ error: 'SYNC_UNAVAILABLE' });
      return null;
    }
    return { uid: identity.uid, repo };
  }

  server.get(base + '/pull', async (req, reply) => {
    if (!readCors(req, reply)) return reply;
    const context = await scope(req, reply);
    if (!context) return reply;
    const cursor = readCursor(req.query);
    if (cursor === null) return reply.code(400).send({ error: 'SYNC_INPUT_INVALID' });
    try {
      return await context.repo.pull(context.uid, cursor);
    } catch (error) {
      return rejectWrite(error, reply);
    }
  });

  server.post(base + '/push', { bodyLimit: atomicPushBytes }, async (req, reply) => {
    if (!writeCors(req, reply)) return reply;
    const context = await scope(req, reply);
    if (!context) return reply;
    const changeSet =
      req.body && typeof req.body === 'object' && 'changes' in req.body ? req.body.changes : null;
    if (exceedsAtomicPushRows(changeSet))
      return reply.code(413).send({ error: 'SYNC_BATCH_TOO_LARGE' });
    if (!validPush(req.body)) return reply.code(400).send({ error: 'SYNC_INPUT_INVALID' });
    try {
      await context.repo.push(context.uid, req.body);
      return reply.code(204).send();
    } catch (error) {
      return rejectWrite(error, reply);
    }
  });
}

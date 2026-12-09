import { parseWeeklySchedulePush, schedulingPullQuery } from '@tutorflow/validation';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { SyncConflict } from '../sync/repository.ts';
import type { createWeeklyScheduleSyncRepository } from '../sync/weekly-schedule-repository.ts';
import { createRouteCors } from './profile-cors.ts';

type Auth = (
  request: FastifyRequest,
  reply: FastifyReply,
) => Promise<{ uid: string; emailVerified?: boolean } | null>;
export type SchedulingRepository = ReturnType<typeof createWeeklyScheduleSyncRepository>;

function rejectWrite(error: unknown, reply: FastifyReply, depth = 0): FastifyReply {
  if (error instanceof SyncConflict) return reply.code(409).send({ error: error.message });
  if (depth < 4 && error && typeof error === 'object') {
    if ('code' in error && (error.code === '23503' || error.code === '23505'))
      return reply.code(409).send({ error: 'SYNC_CONFLICT' });
    if ('cause' in error) return rejectWrite(error.cause, reply, depth + 1);
  }
  return reply.code(503).send({ error: 'SYNC_UNAVAILABLE' });
}

export function registerSchedulingSync(
  server: FastifyInstance,
  authenticate: Auth,
  repo?: SchedulingRepository,
  origin?: string,
) {
  const base = '/api/v1/sync/scheduling';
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
    const input = schedulingPullQuery.safeParse(req.query);
    if (!input.success) return reply.code(400).send({ error: 'SYNC_INPUT_INVALID' });
    try {
      return await context.repo.pull(context.uid, input.data.lastPulledAt ?? 0);
    } catch (error) {
      return rejectWrite(error, reply);
    }
  });

  server.post(base + '/push', { bodyLimit: 4 * 1024 * 1024 }, async (req, reply) => {
    if (!writeCors(req, reply)) return reply;
    const context = await scope(req, reply);
    if (!context) return reply;
    if (!parseWeeklySchedulePush(req.body))
      return reply.code(400).send({ error: 'SYNC_INPUT_INVALID' });
    try {
      await context.repo.push(context.uid, req.body);
      return reply.code(204).send();
    } catch (error) {
      return rejectWrite(error, reply);
    }
  });
}

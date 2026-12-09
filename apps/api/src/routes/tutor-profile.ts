import { tutorProfileInput } from '@tutorflow/validation';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { createProfileCors } from './profile-cors.ts';
import type { TutorProfileRepository } from '../db/profile.ts';

type Authenticate = (
  request: FastifyRequest,
  reply: FastifyReply,
) => Promise<{ uid: string; emailVerified?: boolean } | null>;

export function registerTutorProfile(
  server: FastifyInstance,
  authenticate: Authenticate,
  profiles?: TutorProfileRepository,
  browserOrigin?: string,
) {
  const applyCors = createProfileCors(browserOrigin);
  server.options('/api/v1/users/me', (request, reply) => {
    applyCors(request, reply);
    return reply;
  });

  async function requireTutor(request: FastifyRequest, reply: FastifyReply) {
    if (!applyCors(request, reply)) return null;
    const identity = await authenticate(request, reply);
    if (!identity) return null;
    if (!identity.emailVerified) {
      reply.code(403).send({ error: 'EMAIL_VERIFICATION_REQUIRED' });
      return null;
    }
    if (!profiles) {
      reply.code(503).send({ error: 'PROFILE_UNAVAILABLE' });
      return null;
    }
    return { tutorId: identity.uid, profiles };
  }

  server.get('/api/v1/users/me', async (request, reply) => {
    const context = await requireTutor(request, reply);
    if (!context) return reply;
    try {
      const profile = await context.profiles.get(context.tutorId);
      if (!profile) return reply.code(404).send({ error: 'PROFILE_NOT_FOUND' });
      return profile;
    } catch {
      return reply.code(503).send({ error: 'PROFILE_UNAVAILABLE' });
    }
  });

  server.put('/api/v1/users/me', async (request, reply) => {
    const context = await requireTutor(request, reply);
    if (!context) return reply;
    const profile = tutorProfileInput.safeParse(request.body);
    if (!profile.success) return reply.code(400).send({ error: 'PROFILE_INPUT_INVALID' });
    try {
      return await context.profiles.save(context.tutorId, profile.data);
    } catch {
      return reply.code(503).send({ error: 'PROFILE_UNAVAILABLE' });
    }
  });
}

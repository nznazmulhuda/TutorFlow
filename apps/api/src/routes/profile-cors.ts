import type { FastifyReply, FastifyRequest } from 'fastify';

export function parseBrowserOrigin(value?: string): string | undefined {
  if (!value?.trim()) return undefined;
  const url = new URL(value.trim());
  const loopback = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  if (
    !(url.protocol === 'https:' || (url.protocol === 'http:' && loopback)) ||
    url.username ||
    url.password ||
    url.pathname !== '/' ||
    url.search ||
    url.hash
  ) {
    throw new Error('BROWSER_ORIGIN must be an HTTPS origin or HTTP loopback origin');
  }
  return url.origin;
}

export function createRouteCors(browserOrigin: string | undefined, methods: readonly string[]) {
  return (request: FastifyRequest, reply: FastifyReply) => {
    reply.header('Vary', 'Origin');
    const origin = request.headers.origin;
    if (!origin && request.method !== 'OPTIONS') return true;
    if (!browserOrigin || origin !== browserOrigin) {
      reply.code(403).send({ error: 'ORIGIN_NOT_ALLOWED' });
      return false;
    }

    if (request.method === 'OPTIONS') {
      reply.header('Vary', 'Origin, Access-Control-Request-Method, Access-Control-Request-Headers');
      const method = request.headers['access-control-request-method'];
      const raw = request.headers['access-control-request-headers'];
      const allowedHeaders = new Set(['authorization', 'content-type']);
      if (
        typeof method !== 'string' ||
        !methods.includes(method) ||
        (raw !== undefined &&
          (typeof raw !== 'string' ||
            raw.split(',').some((name) => !allowedHeaders.has(name.trim().toLowerCase()))))
      ) {
        reply.code(403).send({ error: 'PREFLIGHT_NOT_ALLOWED' });
        return false;
      }
      reply.header('Access-Control-Allow-Origin', browserOrigin);
      reply.header('Access-Control-Allow-Methods', methods.join(', '));
      reply.header('Access-Control-Allow-Headers', 'Authorization, Content-Type');
      reply.code(204).send();
      return false;
    }

    reply.header('Access-Control-Allow-Origin', browserOrigin);
    return true;
  };
}

export const createProfileCors = (origin?: string) => createRouteCors(origin, ['GET', 'PUT']);

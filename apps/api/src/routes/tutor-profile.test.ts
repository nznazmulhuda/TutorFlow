import { expect, test, vi } from 'vitest';
import { createServer } from '../app.ts';

const headers = { authorization: 'Bearer abc.def.ghi' };
const url = '/api/v1/users/me';
const tutor = { uid: 'verified-tutor', emailVerified: true };

test('only uses the verified tutor and rejects ownership supplied by the caller', async () => {
  const save = vi.fn(async (_id, profile) => profile);
  const server = createServer({
    verifyIdToken: async () => tutor,
    profiles: { get: async () => null, save },
  });
  try {
    const denied = await server.inject({
      method: 'PUT',
      url,
      headers,
      payload: { displayName: 'Tutor Name', tutorId: 'other' },
    });
    expect(denied.statusCode).toBe(400);
    expect(save).not.toHaveBeenCalled();
    const response = await server.inject({
      method: 'PUT',
      url,
      headers,
      payload: { displayName: ' Tutor Name ' },
    });
    expect(response.statusCode).toBe(200);
    expect(response.headers['cache-control']).toBe('no-store');
    expect(save).toHaveBeenCalledWith('verified-tutor', {
      displayName: 'Tutor Name',
      timezone: 'Asia/Dhaka',
      currency: 'BDT',
    });
  } finally {
    await server.close();
  }
});

test('blocks unverified emails and fails closed when the database is not configured', async () => {
  const unverified = createServer({ verifyIdToken: async () => ({ uid: 'not-verified' }) });
  const unconfigured = createServer({ verifyIdToken: async () => tutor });
  try {
    const action = { method: 'GET' as const, url, headers };
    expect((await unverified.inject(action)).statusCode).toBe(403);
    expect((await unconfigured.inject(action)).statusCode).toBe(503);
  } finally {
    await Promise.all([unverified.close(), unconfigured.close()]);
  }
});

test('only the configured browser origin gets a constrained and uncached profile response', async () => {
  const browserOrigin = 'http://localhost:8081';
  const verifyIdToken = vi.fn(async () => tutor);
  const server = createServer({ browserOrigin, verifyIdToken });
  try {
    const preflight = {
      url,
      method: 'OPTIONS' as const,
      headers: {
        origin: browserOrigin,
        'access-control-request-method': 'PUT',
        'access-control-request-headers': 'authorization, content-type',
      },
    };
    const accepted = await server.inject(preflight);
    expect(accepted.statusCode).toBe(204);
    expect(accepted.headers['access-control-allow-origin']).toBe(browserOrigin);
    expect(accepted.headers.vary).toContain('Access-Control-Request-Headers');
    expect(accepted.headers['access-control-allow-credentials']).toBeUndefined();
    expect(verifyIdToken).not.toHaveBeenCalled();

    const denied = await server.inject({
      ...preflight,
      headers: { ...preflight.headers, origin: 'https://another.example' },
    });
    expect(denied.statusCode).toBe(403);
    expect(denied.headers['access-control-allow-origin']).toBeUndefined();
    const deniedHeaders = await server.inject({
      ...preflight,
      headers: {
        ...preflight.headers,
        'access-control-request-headers': 'authorization,x-user-id',
      },
    });
    expect(deniedHeaders.statusCode).toBe(403);

    const wrongOrigin = await server.inject({ url, headers: { ...headers, origin: 'null' } });
    expect(wrongOrigin.statusCode).toBe(403);
    expect(verifyIdToken).not.toHaveBeenCalled();
    const sameOrigin = await server.inject({ url, headers: { ...headers, origin: browserOrigin } });
    expect(sameOrigin.statusCode).toBe(503); // No repository configured.
    expect(sameOrigin.headers['access-control-allow-origin']).toBe(browserOrigin);
    expect(sameOrigin.headers['cache-control']).toBe('no-store');
  } finally {
    await server.close();
  }
});

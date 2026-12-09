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

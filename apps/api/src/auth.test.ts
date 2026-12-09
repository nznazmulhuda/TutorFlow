import { describe, expect, test, vi } from 'vitest';
import { createServer } from './app.ts';

const request = (authorization?: string) => ({
  method: 'GET' as const,
  url: '/api/v1/auth/session',
  headers: authorization ? { authorization } : undefined,
});

describe('authentication boundary', () => {
  test('rejects malformed input without invoking the provider', async () => {
    const verifyIdToken = vi.fn();
    const server = createServer({ verifyIdToken });
    try {
      expect((await server.inject(request('Bearer invalid'))).statusCode).toBe(401);
      expect(verifyIdToken).not.toHaveBeenCalled();
    } finally {
      await server.close();
    }
  });

  test('returns only the verified identity and disallows caching', async () => {
    const verifyIdToken = vi.fn().mockResolvedValue({ uid: 'verified-tutor' });
    const server = createServer({ verifyIdToken });
    try {
      const result = await server.inject(request('Bearer abc.def.ghi'));
      expect(result.statusCode).toBe(200);
      expect(result.headers['cache-control']).toBe('no-store');
      expect(result.json()).toEqual({ uid: 'verified-tutor' });
      expect(verifyIdToken).toHaveBeenCalledWith('abc.def.ghi');
    } finally {
      await server.close();
    }
  });

  test('treats revoked sessions as unauthorized and unconfigured services as unavailable', async () => {
    const revoked = createServer({
      verifyIdToken: vi.fn().mockRejectedValue({ code: 'auth/id-token-revoked' }),
    });
    const unconfigured = createServer();
    try {
      expect((await revoked.inject(request('Bearer abc.def.ghi'))).statusCode).toBe(401);
      expect((await unconfigured.inject(request('Bearer abc.def.ghi'))).statusCode).toBe(503);
    } finally {
      await Promise.all([revoked.close(), unconfigured.close()]);
    }
  });
});

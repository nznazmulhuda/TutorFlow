import { expect, test } from 'vitest';
import { createServer } from './server.ts';

test('health endpoint answers without cloud credentials', async () => {
  const server = createServer();
  try {
    const result = await server.inject({ method: 'GET', url: '/api/v1/health' });
    expect(result.statusCode).toBe(200);
    expect(result.json()).toEqual({
      status: 'ok',
      service: 'tutorflow-api',
      sync: false,
    });
  } finally {
    await server.close();
  }
});

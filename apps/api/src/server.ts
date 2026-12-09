import Fastify from 'fastify';

export function createServer() {
  const server = Fastify({ logger: false });
  server.get('/api/v1/health', async () => ({ status: 'ok', service: 'tutorflow-api' }));
  return server;
}

const server = createServer();
if (import.meta.main) {
  const port = Number(process.env.PORT ?? 4100);
  await server.listen({ host: '127.0.0.1', port });
}

export default server;

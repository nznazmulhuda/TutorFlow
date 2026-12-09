import type { IncomingMessage, ServerResponse } from 'node:http';
import app from './server.ts';

export default async function handleRequest(request: IncomingMessage, response: ServerResponse) {
  await app.ready();
  app.server.emit('request', request, response);
}

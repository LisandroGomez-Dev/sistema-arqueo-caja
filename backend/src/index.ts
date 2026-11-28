import type { IncomingMessage, ServerResponse } from 'node:http';
import { createRuntimeApp } from './createApp.js';

// Entrypoint serverless oficial para Vercel Functions / Services:
// evita bindear puertos TCP con app.listen y despacha cada request directo a Fastify.
const { app } = createRuntimeApp();

export default async function handler(
  req: IncomingMessage,
  res: ServerResponse,
): Promise<void> {
  await app.ready();
  app.server.emit('request', req, res);
}

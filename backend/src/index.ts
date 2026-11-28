import { createRuntimeApp } from './createApp.js';

// Entrypoint oficial de Fastify para Vercel Functions / Vercel Services
const { app } = createRuntimeApp();

const port = Number(process.env.PORT ?? 3000);
void app.listen({ port, host: '0.0.0.0' }).catch((error) => {
  app.log.error(error);
});

export default app;

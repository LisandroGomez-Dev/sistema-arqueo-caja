import { createRuntimeApp } from './createApp.js';
import { prisma } from './infrastructure/persistence/prismaClient.js';

async function start(): Promise<void> {
  const port = Number(process.env.PORT ?? 3000);
  const { app, catalogo } = createRuntimeApp();

  try {
    // Pre-calentar conexión y catálogos en paralelo para que el primer request sea instantáneo.
    await Promise.all([
      app.listen({ port, host: '0.0.0.0' }),
      catalogo.obtener().catch(() => null),
    ]);
    console.log(`Backend ArqueoCaja escuchando en http://localhost:${port}/api/v1`);
  } catch (error) {
    app.log.error(error);
    await prisma.$disconnect();
    process.exit(1);
  }
}

void start();

import { PrismaClient } from '@prisma/client';

const globalForPrisma = globalThis as typeof globalThis & {
  __prismaArqueoCaja?: PrismaClient;
};

export const prisma = globalForPrisma.__prismaArqueoCaja ?? new PrismaClient();

if (process.env.NODE_ENV !== 'production') {
  globalForPrisma.__prismaArqueoCaja = prisma;
} else {
  // En entornos serverless (Fluid Compute), reutilizar la instancia en el mismo worker
  globalForPrisma.__prismaArqueoCaja = prisma;
}

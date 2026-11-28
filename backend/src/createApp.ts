import 'dotenv/config';
import './instrument.js';
import type { FastifyInstance } from 'fastify';
import { CajaFacade } from './application/facade/CajaFacade.js';
import { AdaptadorGeminiIA } from './infrastructure/ai/AdaptadorGeminiIA.js';
import { buildApp } from './infrastructure/http/app.js';
import { CatalogoCache } from './infrastructure/persistence/CatalogoCache.js';
import { prisma } from './infrastructure/persistence/prismaClient.js';
import { PrismaArqueoRepository } from './infrastructure/persistence/PrismaArqueoRepository.js';
import { PrismaCajaRepository } from './infrastructure/persistence/PrismaCajaRepository.js';
import { PrismaConfiguracionRepository } from './infrastructure/persistence/PrismaConfiguracionRepository.js';
import { PrismaIncidenciaRepository } from './infrastructure/persistence/PrismaIncidenciaRepository.js';
import { PrismaMetodoPagoRepository } from './infrastructure/persistence/PrismaMetodoPagoRepository.js';
import { PrismaMovimientoRepository } from './infrastructure/persistence/PrismaMovimientoRepository.js';
import { PrismaTurnoRepository } from './infrastructure/persistence/PrismaTurnoRepository.js';
import { PrismaUsuarioRepository } from './infrastructure/persistence/PrismaUsuarioRepository.js';
import { BcryptPinHasher } from './infrastructure/security/BcryptPinHasher.js';

function obtenerJwtSecret(): string {
  const secret = process.env.JWT_SECRET?.trim();
  if (secret) {
    return secret;
  }

  if (process.env.NODE_ENV === 'production') {
    throw new Error(
      'La variable de entorno JWT_SECRET es obligatoria en producción.',
    );
  }

  console.warn(
    'AVISO: JWT_SECRET no definida en .env; usando secreto temporal solo para desarrollo local.',
  );
  return 'dev-only-jwt-secret-cambiar-en-env';
}

function normalizarOrigenVercel(valor?: string): string | null {
  const limpio = valor?.trim();
  if (!limpio) return null;
  if (limpio.startsWith('http://') || limpio.startsWith('https://')) {
    return limpio.replace(/\/$/, '');
  }
  return `https://${limpio.replace(/\/$/, '')}`;
}

function obtenerFrontendUrls(): string[] {
  const origenes = new Set<string>();
  const raw = process.env.FRONTEND_URL ?? 'http://localhost:5173';
  for (const url of raw.split(',')) {
    const limpia = url.trim().replace(/\/$/, '');
    if (limpia) origenes.add(limpia);
  }

  for (const vercelHost of [
    process.env.VERCEL_URL,
    process.env.VERCEL_BRANCH_URL,
    process.env.VERCEL_PROJECT_PRODUCTION_URL,
  ]) {
    const origen = normalizarOrigenVercel(vercelHost);
    if (origen) origenes.add(origen);
  }

  return Array.from(origenes);
}

function parsearEnteroPositivo(
  raw: string | undefined,
  valorPorDefecto: number,
): number {
  if (!raw?.trim()) return valorPorDefecto;
  const parsed = Number.parseInt(raw.trim(), 10);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : valorPorDefecto;
}

export interface RuntimeAppContext {
  app: FastifyInstance;
  catalogo: CatalogoCache;
}

export function createRuntimeApp(): RuntimeAppContext {
  const jwtSecret = obtenerJwtSecret();
  const frontendUrls = obtenerFrontendUrls();
  const enableSentry = Boolean(process.env.SENTRY_DSN?.trim());

  const catalogo = new CatalogoCache(prisma);

  const cajaFacade = new CajaFacade({
    turnoRepo: new PrismaTurnoRepository(prisma, catalogo),
    usuarioRepo: new PrismaUsuarioRepository(prisma, catalogo),
    cajaRepo: new PrismaCajaRepository(prisma, catalogo),
    configRepo: new PrismaConfiguracionRepository(prisma, catalogo),
    metodoPagoRepo: new PrismaMetodoPagoRepository(catalogo),
    movimientoRepo: new PrismaMovimientoRepository(prisma, catalogo),
    arqueoRepo: new PrismaArqueoRepository(prisma, catalogo),
    incidenciaRepo: new PrismaIncidenciaRepository(prisma, catalogo),
    copilotoIA: new AdaptadorGeminiIA({
      apiKey: process.env.GEMINI_API_KEY,
      modelo: process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite',
      modeloFallback:
        process.env.GEMINI_FALLBACK_MODEL ?? 'gemini-3.1-flash-lite',
      timeoutMs: 8000,
    }),
    pinHasher: new BcryptPinHasher(),
  });

  const app = buildApp({
    cajaFacade,
    jwtSecret,
    frontendUrls,
    enableSentry,
    iaRateLimit: {
      maxRequests: parsearEnteroPositivo(process.env.IA_RATE_LIMIT_MAX, 15),
      windowMs: parsearEnteroPositivo(
        process.env.IA_RATE_LIMIT_WINDOW_MS,
        60_000,
      ),
    },
  });

  return { app, catalogo };
}

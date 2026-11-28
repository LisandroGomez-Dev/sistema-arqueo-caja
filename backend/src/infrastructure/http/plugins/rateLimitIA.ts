import type { FastifyReply, FastifyRequest } from 'fastify';

export interface OpcionesRateLimitIA {
  maxRequests: number;
  windowMs: number;
}

function obtenerClaveCliente(request: FastifyRequest): string {
  const forwarded = request.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.trim().length > 0) {
    const primeraIp = forwarded.split(',')[0]?.trim();
    if (primeraIp) {
      return `ip:${primeraIp}`;
    }
  } else if (Array.isArray(forwarded) && forwarded[0]?.trim()) {
    return `ip:${forwarded[0].trim()}`;
  }

  return `ip:${request.ip || 'desconocida'}`;
}

export function crearRateLimitIA(opciones?: Partial<OpcionesRateLimitIA>) {
  const maxRequests = opciones?.maxRequests ?? 15;
  const windowMs = opciones?.windowMs ?? 60_000;
  const registros = new Map<string, number[]>();

  return async function verificarRateLimitIA(
    request: FastifyRequest,
    reply: FastifyReply,
  ): Promise<void> {
    if (maxRequests <= 0 || windowMs <= 0) {
      return;
    }

    const ahora = Date.now();
    const inicioVentana = ahora - windowMs;
    const clave = obtenerClaveCliente(request);

    const historialPrevio = registros.get(clave) ?? [];
    const historialVigente = historialPrevio.filter((ts) => ts > inicioVentana);

    if (historialVigente.length >= maxRequests) {
      const masAntiguo = historialVigente[0] ?? ahora;
      const retryAfterSegundos = Math.max(
        1,
        Math.ceil((masAntiguo + windowMs - ahora) / 1000),
      );

      registros.set(clave, historialVigente);
      reply.header('X-RateLimit-Limit', String(maxRequests));
      reply.header('X-RateLimit-Remaining', '0');
      reply.header('Retry-After', String(retryAfterSegundos));

      return reply.status(429).send({
        codigo: 'LIMITE_CONSULTAS_IA',
        message: `Alcanzaste el límite temporal de consultas al Copiloto IA (${maxRequests} por minuto). Esperá ${retryAfterSegundos}s o cargá el movimiento manualmente.`,
      });
    }

    historialVigente.push(ahora);
    registros.set(clave, historialVigente);

    // Limpieza liviana para evitar crecimiento indefinido en memoria
    if (registros.size > 500) {
      for (const [k, timestamps] of registros.entries()) {
        const activos = timestamps.filter((ts) => ts > inicioVentana);
        if (activos.length === 0) {
          registros.delete(k);
        } else {
          registros.set(k, activos);
        }
      }
    }

    reply.header('X-RateLimit-Limit', String(maxRequests));
    reply.header(
      'X-RateLimit-Remaining',
      String(Math.max(0, maxRequests - historialVigente.length)),
    );
  };
}

import { describe, expect, it } from 'vitest';
import { CajaFacade } from '../../src/application/facade/CajaFacade.js';
import { buildApp } from '../../src/infrastructure/http/app.js';
import {
  crearContextoEnMemoria,
  TEST_IDS,
} from '../helpers/inMemoryAdapters.js';

function crearAppDePrueba(iaRateLimit?: { maxRequests: number; windowMs: number }) {
  const ctx = crearContextoEnMemoria();
  const cajaFacade = new CajaFacade(ctx);
  return {
    ctx,
    app: buildApp({
      cajaFacade,
      jwtSecret: 'test-jwt-secret-arqueo-caja',
      frontendUrls: ['http://localhost:5173'],
      enableSentry: false,
      iaRateLimit,
    }),
  };
}

describe('API REST · Copiloto IA Carga por Texto/Voz (Issue #8 · RN-09, R3)', () => {
  it('exige JWT (401), valida entrada (400), sugiere sin persistir (200) y degrada con 503 sin bloquear mostrador', async () => {
    const { ctx, app } = crearAppDePrueba();

    const sinAuth = await app.inject({
      method: 'POST',
      url: '/api/v1/ia/interpretar-movimiento',
      payload: { texto: 'Salió 8500 en efectivo para el sodero' },
    });
    expect(sinAuth.statusCode).toBe(401);

    const loginC1 = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { id_usuario: TEST_IDS.cajero1, pin: '1234' },
    });
    const tokenC1 = (loginC1.json() as { token: string }).token;

    const apertura = await app.inject({
      method: 'POST',
      url: '/api/v1/turnos/abrir',
      headers: { authorization: `Bearer ${tokenC1}` },
      payload: { id_caja: TEST_IDS.caja1, fondo_inicial_efectivo: '15000.00' },
    });
    const idTurno = apertura.json().turno.id_turno as string;

    const entradaVacia = await app.inject({
      method: 'POST',
      url: '/api/v1/ia/interpretar-movimiento',
      headers: { authorization: `Bearer ${tokenC1}` },
      payload: { texto: '   ' },
    });
    expect(entradaVacia.statusCode).toBe(400);

    const sugerencia = await app.inject({
      method: 'POST',
      url: '/api/v1/ia/interpretar-movimiento',
      headers: { authorization: `Bearer ${tokenC1}` },
      payload: { texto: 'Vendí 12500 por QR mostrador' },
    });
    expect(sugerencia.statusCode).toBe(200);
    const body = sugerencia.json();
    expect(body.borrador.tipo_movimiento).toBe('INGRESO');
    expect(body.borrador.codigo_metodo_pago).toBe('QR_TRANSFERENCIA');
    expect(body.borrador.monto_operacion).toBe('12500.00');
    expect(body.borradores).toHaveLength(1);
    expect(body.items_detectados).toEqual([]);

    const multi = await app.inject({
      method: 'POST',
      url: '/api/v1/ia/interpretar-movimiento',
      headers: { authorization: `Bearer ${tokenC1}` },
      payload: { texto: 'Vendí productos de 1k, 2k y 5k por QR' },
    });
    expect(multi.statusCode).toBe(200);
    const bodyMulti = multi.json();
    expect(bodyMulti.items_detectados).toHaveLength(3);
    expect(bodyMulti.total_items_calculado).toBe('8000.00');
    expect(bodyMulti.borrador.monto_operacion).toBe('8000.00');

    // No persistió todavía (RN-09)
    const libro = await app.inject({
      method: 'GET',
      url: `/api/v1/turnos/${idTurno}/movimientos`,
      headers: { authorization: `Bearer ${tokenC1}` },
    });
    expect(libro.json().movimientos).toHaveLength(0);

    // Caída de IA -> 503 COPILOTO_IA_NO_DISPONIBLE, carga manual sigue devolviendo 201
    ctx.copilotoIA.simularError503 = true;
    const caida = await app.inject({
      method: 'POST',
      url: '/api/v1/ia/interpretar-movimiento',
      headers: { authorization: `Bearer ${tokenC1}` },
      payload: { texto: 'Cobré 5000' },
    });
    expect(caida.statusCode).toBe(503);
    expect(caida.json().codigo).toBe('COPILOTO_IA_NO_DISPONIBLE');

    const manual = await app.inject({
      method: 'POST',
      url: `/api/v1/turnos/${idTurno}/movimientos`,
      headers: { authorization: `Bearer ${tokenC1}` },
      payload: {
        tipo_movimiento: 'INGRESO',
        codigo_metodo_pago: 'EFECTIVO',
        monto_operacion: '5000.00',
        concepto_descripcion: 'Carga manual de respaldo',
      },
    });
    expect(manual.statusCode).toBe(201);
  });

  it('POST /ia/leer-comprobante exige JWT (401), valida imagen/MIME (400), sugiere con metadatos (200) y degrada con 503', async () => {
    const { ctx, app } = crearAppDePrueba();
    const fakePngBase64 =
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

    const sinAuth = await app.inject({
      method: 'POST',
      url: '/api/v1/ia/leer-comprobante',
      payload: { imagen_base64: fakePngBase64, mime_type: 'image/png' },
    });
    expect(sinAuth.statusCode).toBe(401);

    const loginC1 = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { id_usuario: TEST_IDS.cajero1, pin: '1234' },
    });
    const tokenC1 = (loginC1.json() as { token: string }).token;

    const apertura = await app.inject({
      method: 'POST',
      url: '/api/v1/turnos/abrir',
      headers: { authorization: `Bearer ${tokenC1}` },
      payload: { id_caja: TEST_IDS.caja1, fondo_inicial_efectivo: '15000.00' },
    });
    const idTurno = apertura.json().turno.id_turno as string;

    const mimeInvalido = await app.inject({
      method: 'POST',
      url: '/api/v1/ia/leer-comprobante',
      headers: { authorization: `Bearer ${tokenC1}` },
      payload: { imagen_base64: fakePngBase64, mime_type: 'application/pdf' },
    });
    expect(mimeInvalido.statusCode).toBe(400);

    const base64Vacio = await app.inject({
      method: 'POST',
      url: '/api/v1/ia/leer-comprobante',
      headers: { authorization: `Bearer ${tokenC1}` },
      payload: { imagen_base64: '   ', mime_type: 'image/png' },
    });
    expect(base64Vacio.statusCode).toBe(400);

    const lectura = await app.inject({
      method: 'POST',
      url: '/api/v1/ia/leer-comprobante',
      headers: { authorization: `Bearer ${tokenC1}` },
      payload: {
        imagen_base64: `data:image/png;base64,${fakePngBase64}`,
        mime_type: 'image/png',
        nota_opcional: 'Transferencia cliente mostrador',
      },
    });
    expect(lectura.statusCode).toBe(200);
    const body = lectura.json();
    expect(body.borrador.tipo_movimiento).toBe('INGRESO');
    expect(body.borrador.codigo_metodo_pago).toBe('QR_TRANSFERENCIA');
    expect(body.borrador.monto_operacion).toBe('14500.00');
    expect(body.metadatos_comprobante?.numero_comprobante).toBe('OP-984512');

    // Confirmación humana explícita con origen IA_COMPROBANTE
    const confirmado = await app.inject({
      method: 'POST',
      url: `/api/v1/turnos/${idTurno}/movimientos`,
      headers: { authorization: `Bearer ${tokenC1}` },
      payload: {
        tipo_movimiento: body.borrador.tipo_movimiento,
        codigo_metodo_pago: body.borrador.codigo_metodo_pago,
        monto_operacion: body.borrador.monto_operacion,
        concepto_descripcion: body.borrador.concepto_descripcion,
        origen_carga: 'IA_COMPROBANTE',
      },
    });
    expect(confirmado.statusCode).toBe(201);
    expect(confirmado.json().movimiento.origen_carga).toBe('IA_COMPROBANTE');

    // Caída de IA -> 503
    ctx.copilotoIA.simularError503 = true;
    const caida = await app.inject({
      method: 'POST',
      url: '/api/v1/ia/leer-comprobante',
      headers: { authorization: `Bearer ${tokenC1}` },
      payload: { imagen_base64: fakePngBase64, mime_type: 'image/png' },
    });
    expect(caida.statusCode).toBe(503);
    expect(caida.json().codigo).toBe('COPILOTO_IA_NO_DISPONIBLE');
  });

  it('aplica rate-limit por IP en /api/v1/ia/* devolviendo 429 LIMITE_CONSULTAS_IA con Retry-After', async () => {
    const { app } = crearAppDePrueba({ maxRequests: 2, windowMs: 60_000 });

    const loginC1 = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { id_usuario: TEST_IDS.cajero1, pin: '1234' },
    });
    const tokenC1 = (loginC1.json() as { token: string }).token;

    const r1 = await app.inject({
      method: 'POST',
      url: '/api/v1/ia/interpretar-movimiento',
      headers: {
        authorization: `Bearer ${tokenC1}`,
        'x-forwarded-for': '203.0.113.10',
      },
      payload: { texto: 'Vendí 1000 en efectivo' },
    });
    expect(r1.statusCode).toBe(200);
    expect(r1.headers['x-ratelimit-limit']).toBe('2');
    expect(r1.headers['x-ratelimit-remaining']).toBe('1');

    const r2 = await app.inject({
      method: 'POST',
      url: '/api/v1/ia/interpretar-movimiento',
      headers: {
        authorization: `Bearer ${tokenC1}`,
        'x-forwarded-for': '203.0.113.10',
      },
      payload: { texto: 'Vendí 2000 en efectivo' },
    });
    expect(r2.statusCode).toBe(200);
    expect(r2.headers['x-ratelimit-remaining']).toBe('0');

    const r3 = await app.inject({
      method: 'POST',
      url: '/api/v1/ia/interpretar-movimiento',
      headers: {
        authorization: `Bearer ${tokenC1}`,
        'x-forwarded-for': '203.0.113.10',
      },
      payload: { texto: 'Vendí 3000 en efectivo' },
    });
    expect(r3.statusCode).toBe(429);
    expect(r3.json().codigo).toBe('LIMITE_CONSULTAS_IA');
    expect(Number(r3.headers['retry-after'])).toBeGreaterThanOrEqual(1);

    // Otra IP mantiene su propia cuota
    const otraIp = await app.inject({
      method: 'POST',
      url: '/api/v1/ia/interpretar-movimiento',
      headers: {
        authorization: `Bearer ${tokenC1}`,
        'x-forwarded-for': '198.51.100.22',
      },
      payload: { texto: 'Vendí 4000 en efectivo' },
    });
    expect(otraIp.statusCode).toBe(200);
  });
});

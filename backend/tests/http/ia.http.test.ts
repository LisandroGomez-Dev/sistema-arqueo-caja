import { describe, expect, it } from 'vitest';
import { CajaFacade } from '../../src/application/facade/CajaFacade.js';
import { buildApp } from '../../src/infrastructure/http/app.js';
import {
  crearContextoEnMemoria,
  TEST_IDS,
} from '../helpers/inMemoryAdapters.js';

function crearAppDePrueba() {
  const ctx = crearContextoEnMemoria();
  const cajaFacade = new CajaFacade(ctx);
  return {
    ctx,
    app: buildApp({
      cajaFacade,
      jwtSecret: 'test-jwt-secret-arqueo-caja',
      frontendUrls: ['http://localhost:5173'],
      enableSentry: false,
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
});

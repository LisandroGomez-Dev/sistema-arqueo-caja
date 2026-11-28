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

describe('API REST · Asistente Operativo 24/7 e Incidencias (Issue #10 · RF-08, RN-10)', () => {
  it('permite consultar asistente (200), guardar parte (201), restringir listado/resolución a ENCARGADO (403) y resolver (200)', async () => {
    const { ctx, app } = crearAppDePrueba();

    const sinAuth = await app.inject({
      method: 'GET',
      url: '/api/v1/incidencias',
    });
    expect(sinAuth.statusCode).toBe(401);

    const loginC1 = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { id_usuario: TEST_IDS.cajero1, pin: '1234' },
    });
    const tokenC1 = (loginC1.json() as { token: string }).token;

    const loginEnc = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { id_usuario: TEST_IDS.encargado, pin: '5678' },
    });
    const tokenEnc = (loginEnc.json() as { token: string }).token;

    const apertura = await app.inject({
      method: 'POST',
      url: '/api/v1/turnos/abrir',
      headers: { authorization: `Bearer ${tokenC1}` },
      payload: { id_caja: TEST_IDS.caja1, fondo_inicial_efectivo: '15000.00' },
    });
    const idTurno = apertura.json().turno.id_turno as string;

    const consultaVacia = await app.inject({
      method: 'POST',
      url: '/api/v1/ia/asistente-operativo',
      headers: { authorization: `Bearer ${tokenC1}` },
      payload: { id_turno: idTurno, consulta: 'hi' },
    });
    expect(consultaVacia.statusCode).toBe(400);

    const soporte = await app.inject({
      method: 'POST',
      url: '/api/v1/ia/asistente-operativo',
      headers: { authorization: `Bearer ${tokenC1}` },
      payload: {
        id_turno: idTurno,
        consulta: 'Se cortó el posnet con un cobro de $12.500 y debitó al cliente',
      },
    });
    expect(soporte.statusCode).toBe(200);
    const bodySoporte = soporte.json();
    expect(bodySoporte.borrador_incidencia.categoria_incidencia).toBe('POSNET');

    const parte = await app.inject({
      method: 'POST',
      url: `/api/v1/turnos/${idTurno}/incidencias`,
      headers: { authorization: `Bearer ${tokenC1}` },
      payload: bodySoporte.borrador_incidencia,
    });
    expect(parte.statusCode).toBe(201);
    const idIncidencia = parte.json().incidencia.id_incidencia as string;
    expect(parte.json().incidencia.estado_incidencia).toBe('PENDIENTE');

    // CAJERO bloqueado para listar o resolver incidencias (403)
    const cajeroLista = await app.inject({
      method: 'GET',
      url: '/api/v1/incidencias',
      headers: { authorization: `Bearer ${tokenC1}` },
    });
    expect(cajeroLista.statusCode).toBe(403);

    const cajeroResuelve = await app.inject({
      method: 'PATCH',
      url: `/api/v1/incidencias/${idIncidencia}/resolver`,
      headers: { authorization: `Bearer ${tokenC1}` },
    });
    expect(cajeroResuelve.statusCode).toBe(403);

    // ENCARGADO consulta y resuelve
    const encLista = await app.inject({
      method: 'GET',
      url: '/api/v1/incidencias?estado_incidencia=PENDIENTE',
      headers: { authorization: `Bearer ${tokenEnc}` },
    });
    expect(encLista.statusCode).toBe(200);
    expect(encLista.json().incidencias).toHaveLength(1);
    expect(encLista.json().resumen.pendientes).toBe(1);

    const encResuelve = await app.inject({
      method: 'PATCH',
      url: `/api/v1/incidencias/${idIncidencia}/resolver`,
      headers: { authorization: `Bearer ${tokenEnc}` },
    });
    expect(encResuelve.statusCode).toBe(200);
    expect(encResuelve.json().incidencia.estado_incidencia).toBe('RESUELTA');

    // Doble resolución rechazada con 409
    const doble = await app.inject({
      method: 'PATCH',
      url: `/api/v1/incidencias/${idIncidencia}/resolver`,
      headers: { authorization: `Bearer ${tokenEnc}` },
    });
    expect(doble.statusCode).toBe(409);

    // Caída IA -> 503 sin afectar POST /incidencias manual
    ctx.copilotoIA.simularError503 = true;
    const caida = await app.inject({
      method: 'POST',
      url: '/api/v1/ia/asistente-operativo',
      headers: { authorization: `Bearer ${tokenC1}` },
      payload: { id_turno: idTurno, consulta: 'Se cayó internet en caja 1' },
    });
    expect(caida.statusCode).toBe(503);
  });
});

import { describe, expect, it } from 'vitest';
import { CajaFacade } from '../../src/application/facade/CajaFacade.js';
import {
  CopilotoIANoDisponibleError,
  RolNoAutorizadoError,
  TurnoCerradoError,
} from '../../src/domain/errors/DominioError.js';
import {
  crearContextoEnMemoria,
  TEST_IDS,
} from '../helpers/inMemoryAdapters.js';

describe('CajaFacade · Asistente Operativo 24/7 e Incidencias (Issue #10 · RF-08, RN-10)', () => {
  it('orienta al operador en solo lectura, detecta descuadres y permite confirmar parte de incidencia', async () => {
    const ctx = crearContextoEnMemoria();
    const facade = new CajaFacade(ctx);

    const turno = await facade.abrirTurno(
      TEST_IDS.cajero1,
      TEST_IDS.caja1,
      '15000.00',
    );

    await facade.registrarMovimiento({
      idTurno: turno.id_turno,
      idUsuario: TEST_IDS.cajero1,
      rolUsuario: 'CAJERO',
      codigoMetodoPago: 'EFECTIVO',
      tipoMovimiento: 'INGRESO',
      montoOperacion: '12500.00',
      conceptoDescripcion: 'Transferencia cliente Mesa 3',
      origenCarga: 'MANUAL',
    });

    const diag = await facade.consultarAsistenteOperativoIA({
      idTurno: turno.id_turno,
      idUsuario: TEST_IDS.cajero1,
      rolUsuario: 'CAJERO',
      consulta:
        'Me falta efectivo al contar pero me sobra en QR, ¿qué pudo haber pasado?',
    });

    expect(diag.respuesta_operativa.length).toBeGreaterThan(10);
    expect(diag.posibles_causas_descuadre.length).toBeGreaterThan(0);
    expect(diag.borrador_incidencia?.categoria_incidencia).toBe('DESCUADRE');

    // RN-10: la consulta IA NO creó la incidencia todavía
    const antes = await facade.listarIncidencias({ rolUsuario: 'ENCARGADO' });
    expect(antes.incidencias).toHaveLength(0);

    // Operador confirma y persiste el parte
    const creada = await facade.registrarIncidenciaTurno({
      idTurno: turno.id_turno,
      idUsuario: TEST_IDS.cajero1,
      rolUsuario: 'CAJERO',
      categoriaIncidencia:
        diag.borrador_incidencia?.categoria_incidencia ?? 'DESCUADRE',
      detalleIncidencia:
        diag.borrador_incidencia?.detalle_incidencia ??
        'Posible cobro por transferencia cargado en efectivo.',
    });

    expect(creada.estado_incidencia).toBe('PENDIENTE');
    expect(creada.caja.numero_caja).toBe(1);
    expect(creada.usuario_reporte.id_usuario).toBe(TEST_IDS.cajero1);

    // Rol CAJERO no puede listar ni resolver incidencias (RN-08)
    await expect(
      facade.listarIncidencias({ rolUsuario: 'CAJERO' }),
    ).rejects.toThrow(RolNoAutorizadoError);

    await expect(
      facade.resolverIncidencia({
        idIncidencia: creada.id_incidencia,
        idUsuarioEncargado: TEST_IDS.cajero1,
        rolUsuario: 'CAJERO',
      }),
    ).rejects.toThrow(RolNoAutorizadoError);

    // Rol ENCARGADO resuelve con trazabilidad
    const resuelta = await facade.resolverIncidencia({
      idIncidencia: creada.id_incidencia,
      idUsuarioEncargado: TEST_IDS.encargado,
      rolUsuario: 'ENCARGADO',
    });

    expect(resuelta.estado_incidencia).toBe('RESUELTA');
    expect(resuelta.usuario_resolucion?.id_usuario).toBe(TEST_IDS.encargado);
    expect(resuelta.fecha_hora_resolucion).toBeTruthy();

    const listado = await facade.listarIncidencias({ rolUsuario: 'ENCARGADO' });
    expect(listado.resumen).toEqual({
      total: 1,
      pendientes: 0,
      resueltas: 1,
    });
  });

  it('degrada con 503 si falla IA y sigue permitiendo registro manual en turno abierto, bloqueando turnos cerrados', async () => {
    const ctx = crearContextoEnMemoria();
    const facade = new CajaFacade(ctx);

    const turno = await facade.abrirTurno(
      TEST_IDS.cajero1,
      TEST_IDS.caja1,
      '10000.00',
    );

    ctx.copilotoIA.simularError503 = true;
    await expect(
      facade.consultarAsistenteOperativoIA({
        idTurno: turno.id_turno,
        idUsuario: TEST_IDS.cajero1,
        rolUsuario: 'CAJERO',
        consulta: 'Se cortó el posnet con un cliente en línea',
      }),
    ).rejects.toThrow(CopilotoIANoDisponibleError);

    // Registro manual sin IA (R3)
    const manual = await facade.registrarIncidenciaTurno({
      idTurno: turno.id_turno,
      idUsuario: TEST_IDS.cajero1,
      rolUsuario: 'CAJERO',
      categoriaIncidencia: 'POSNET',
      detalleIncidencia: 'Posnet sin señal durante cobro de $12.500.',
    });
    expect(manual.estado_incidencia).toBe('PENDIENTE');

    await facade.cerrarTurno({
      idTurno: turno.id_turno,
      idUsuarioCierre: TEST_IDS.cajero1,
      rolUsuario: 'CAJERO',
      efectivoDeclarado: '10000.00',
    });

    await expect(
      facade.registrarIncidenciaTurno({
        idTurno: turno.id_turno,
        idUsuario: TEST_IDS.cajero1,
        rolUsuario: 'CAJERO',
        categoriaIncidencia: 'OTRO',
        detalleIncidencia: 'Intento post cierre',
      }),
    ).rejects.toThrow(TurnoCerradoError);
  });
});

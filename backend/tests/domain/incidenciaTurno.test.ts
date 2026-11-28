import { describe, expect, it } from 'vitest';
import { IncidenciaTurno } from '../../src/domain/entities/IncidenciaTurno.js';
import {
  DetalleIncidenciaObligatorioError,
  IncidenciaYaResueltaError,
} from '../../src/domain/errors/DominioError.js';

describe('Entidad IncidenciaTurno (Issue #10 · RN-10)', () => {
  it('exige detalle de al menos 5 caracteres e inicia en estado PENDIENTE', () => {
    expect(() =>
      IncidenciaTurno.crearNueva({
        idIncidencia: 'inc-1',
        idTurno: 'turno-1',
        idUsuarioReporte: 'user-1',
        categoriaIncidencia: 'POSNET',
        detalleIncidencia: '  mal ',
      }),
    ).toThrow(DetalleIncidenciaObligatorioError);

    const inc = IncidenciaTurno.crearNueva({
      idIncidencia: 'inc-1',
      idTurno: 'turno-1',
      idUsuarioReporte: 'user-1',
      categoriaIncidencia: 'POSNET',
      detalleIncidencia: 'Corte intermitente del posnet en cobro con débito.',
    });

    expect(inc.getEstado()).toBe('PENDIENTE');
    expect(inc.getIdUsuarioResolucion()).toBeNull();
    expect(inc.getFechaHoraResolucion()).toBeNull();
  });

  it('permite resolver una única vez y rechaza doble resolución', () => {
    const inc = IncidenciaTurno.crearNueva({
      idIncidencia: 'inc-2',
      idTurno: 'turno-1',
      idUsuarioReporte: 'user-1',
      categoriaIncidencia: 'QR_PENDIENTE',
      detalleIncidencia: 'Transferencia demorada de cliente por $12.500.',
    });

    const fecha = new Date('2026-11-28T18:30:00Z');
    inc.resolver('encargado-1', fecha);

    expect(inc.getEstado()).toBe('RESUELTA');
    expect(inc.getIdUsuarioResolucion()).toBe('encargado-1');
    expect(inc.getFechaHoraResolucion()).toEqual(fecha);

    expect(() => inc.resolver('encargado-1')).toThrow(
      IncidenciaYaResueltaError,
    );
  });
});

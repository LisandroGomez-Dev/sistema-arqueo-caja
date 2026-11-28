import { describe, expect, it } from 'vitest';
import { CajaFacade } from '../../src/application/facade/CajaFacade.js';
import {
  CopilotoIANoDisponibleError,
  EntradaIAInvalidaError,
} from '../../src/domain/errors/DominioError.js';
import {
  crearContextoEnMemoria,
  TEST_IDS,
} from '../helpers/inMemoryAdapters.js';

describe('CajaFacade · Carga Rápida Copiloto IA (Issue #8 · RN-09, R3)', () => {
  it('devuelve un borrador editable sin impactar el libro contable hasta confirmación humana', async () => {
    const ctx = crearContextoEnMemoria();
    const facade = new CajaFacade(ctx);

    const turno = await facade.abrirTurno(
      TEST_IDS.cajero1,
      TEST_IDS.caja1,
      '15000.00',
    );

    const sugerencia = await facade.solicitarBorradorIA({
      texto: 'Salió 8500 en efectivo para el sodero',
    });

    expect(sugerencia.borrador.tipo_movimiento).toBe('EGRESO');
    expect(sugerencia.borrador.monto_operacion).toBe('8500.00');
    expect(sugerencia.borrador.codigo_metodo_pago).toBe('EFECTIVO');
    expect(sugerencia.borrador.es_confiable).toBe(true);

    // RN-09: la sugerencia NO altera movimientos ni subtotales todavía
    const libroAntes = await facade.listarMovimientosTurno(turno.id_turno, {
      idUsuario: TEST_IDS.cajero1,
      rolUsuario: 'CAJERO',
    });
    expect(libroAntes).toHaveLength(0);

    // Confirmación humana explícita con origen IA_VOZ_TEXTO
    const confirmado = await facade.registrarMovimiento({
      idTurno: turno.id_turno,
      idUsuario: TEST_IDS.cajero1,
      rolUsuario: 'CAJERO',
      codigoMetodoPago: sugerencia.borrador.codigo_metodo_pago,
      tipoMovimiento: sugerencia.borrador.tipo_movimiento,
      montoOperacion: sugerencia.borrador.monto_operacion,
      conceptoDescripcion: 'Pago a proveedor de soda',
      origenCarga: 'IA_VOZ_TEXTO',
    });

    expect(confirmado.movimiento.origen_carga).toBe('IA_VOZ_TEXTO');
    const efec = confirmado.turno.subtotales_por_metodo.find(
      (m) => m.codigo_metodo === 'EFECTIVO',
    );
    expect(efec?.monto_esperado).toBe('6500.00');
  });

  it('marca es_confiable=false cuando confianza < 0.80, rechaza entrada vacía y degrada con 503 sin bloquear carga manual (R3)', async () => {
    const ctx = crearContextoEnMemoria();
    const facade = new CajaFacade(ctx);

    await expect(
      facade.solicitarBorradorIA({ texto: '   ' }),
    ).rejects.toThrow(EntradaIAInvalidaError);

    ctx.copilotoIA.simularBajaConfianza = true;
    const bajaConf = await facade.solicitarBorradorIA({
      texto: 'Vendí 12500 por QR',
    });
    expect(bajaConf.borrador.es_confiable).toBe(false);
    expect(bajaConf.borrador.requiere_revision).toBe(true);

    ctx.copilotoIA.simularError503 = true;
    await expect(
      facade.solicitarBorradorIA({ texto: 'Cobré 1000 en efectivo' }),
    ).rejects.toThrow(CopilotoIANoDisponibleError);

    // R3: el mostrador sigue operando normalmente de forma manual
    const turno = await facade.abrirTurno(
      TEST_IDS.cajero1,
      TEST_IDS.caja1,
      '10000.00',
    );
    const manual = await facade.registrarMovimiento({
      idTurno: turno.id_turno,
      idUsuario: TEST_IDS.cajero1,
      rolUsuario: 'CAJERO',
      codigoMetodoPago: 'EFECTIVO',
      tipoMovimiento: 'INGRESO',
      montoOperacion: '1000.00',
      conceptoDescripcion: 'Carga manual tras caída IA',
      origenCarga: 'MANUAL',
    });
    expect(manual.movimiento.origen_carga).toBe('MANUAL');
  });

  it('devuelve listado verificable y calcula total exacto para múltiples productos', async () => {
    const ctx = crearContextoEnMemoria();
    const facade = new CajaFacade(ctx);

    const res = await facade.solicitarBorradorIA({
      texto: 'Vendí productos de 1k, 2k y 5k por QR',
    });

    expect(res.items_detectados).toHaveLength(3);
    expect(res.total_items_calculado).toBe('8000.00');
    expect(res.borradores).toHaveLength(1);
    expect(res.borrador.codigo_metodo_pago).toBe('QR_TRANSFERENCIA');
    expect(res.borrador.monto_operacion).toBe('8000.00');
  });
});

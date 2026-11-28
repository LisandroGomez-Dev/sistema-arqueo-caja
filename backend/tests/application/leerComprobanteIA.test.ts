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

const FAKE_PNG_BASE64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

describe('CajaFacade · Lectura de Comprobantes IA (Issue #9 · RF-07, RN-09, R3)', () => {
  it('extrae borrador y metadatos de comprobante sin persistir hasta confirmación con IA_COMPROBANTE', async () => {
    const ctx = crearContextoEnMemoria();
    const facade = new CajaFacade(ctx);

    const turno = await facade.abrirTurno(
      TEST_IDS.cajero1,
      TEST_IDS.caja1,
      '10000.00',
    );

    const lectura = await facade.leerComprobanteIA({
      imagenBase64: `data:image/png;base64,${FAKE_PNG_BASE64}`,
      mimeType: 'image/png',
      notaOpcional: 'Transferencia cliente mesa 2',
    });

    expect(lectura.borrador.tipo_movimiento).toBe('INGRESO');
    expect(lectura.borrador.codigo_metodo_pago).toBe('QR_TRANSFERENCIA');
    expect(lectura.borrador.monto_operacion).toBe('14500.00');
    expect(lectura.metadatos_comprobante?.numero_comprobante).toBe('OP-984512');

    // RN-09: la lectura NO impactó el Libro Diario
    const libroAntes = await facade.listarMovimientosTurno(turno.id_turno, {
      idUsuario: TEST_IDS.cajero1,
      rolUsuario: 'CAJERO',
    });
    expect(libroAntes).toHaveLength(0);

    // Confirmación humana explícita con origen IA_COMPROBANTE
    const confirmado = await facade.registrarMovimiento({
      idTurno: turno.id_turno,
      idUsuario: TEST_IDS.cajero1,
      rolUsuario: 'CAJERO',
      codigoMetodoPago: lectura.borrador.codigo_metodo_pago,
      tipoMovimiento: lectura.borrador.tipo_movimiento,
      montoOperacion: lectura.borrador.monto_operacion,
      conceptoDescripcion: lectura.borrador.concepto_descripcion,
      origenCarga: 'IA_COMPROBANTE',
    });

    expect(confirmado.movimiento.origen_carga).toBe('IA_COMPROBANTE');
    const qr = confirmado.turno.subtotales_por_metodo.find(
      (m) => m.codigo_metodo === 'QR_TRANSFERENCIA',
    );
    expect(qr?.monto_esperado).toBe('14500.00');
  });

  it('valida imagen/MIME (400) y degrada con 503 sin bloquear carga manual (R3)', async () => {
    const ctx = crearContextoEnMemoria();
    const facade = new CajaFacade(ctx);

    await expect(
      facade.leerComprobanteIA({
        imagenBase64: '   ',
        mimeType: 'image/png',
      }),
    ).rejects.toThrow(EntradaIAInvalidaError);

    await expect(
      facade.leerComprobanteIA({
        imagenBase64: FAKE_PNG_BASE64,
        mimeType: 'application/pdf',
      }),
    ).rejects.toThrow(EntradaIAInvalidaError);

    ctx.copilotoIA.simularError503 = true;
    await expect(
      facade.leerComprobanteIA({
        imagenBase64: FAKE_PNG_BASE64,
        mimeType: 'image/png',
      }),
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
      codigoMetodoPago: 'QR_TRANSFERENCIA',
      tipoMovimiento: 'INGRESO',
      montoOperacion: '14500.00',
      conceptoDescripcion: 'Carga manual tras caída de lector IA',
      origenCarga: 'MANUAL',
    });
    expect(manual.movimiento.origen_carga).toBe('MANUAL');
  });
});

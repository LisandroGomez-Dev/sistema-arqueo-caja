import { describe, expect, it } from 'vitest';
import { CopilotoIANoDisponibleError } from '../../src/domain/errors/DominioError.js';
import {
  AdaptadorGeminiIA,
  parsearRespuestaBorradorGemini,
  parsearRespuestaCargaGemini,
  parsearRespuestaComprobanteGemini,
  parsearRespuestaDiagnosticoGemini,
} from '../../src/infrastructure/ai/AdaptadorGeminiIA.js';

describe('AdaptadorGeminiIA (Issue #8 · RN-02, RN-09, R2, R3)', () => {
  it('parsea JSON limpio normalizando decimales exactos con Dinero', () => {
    const borrador = parsearRespuestaBorradorGemini(
      JSON.stringify({
        tipo_movimiento: 'INGRESO',
        monto_operacion: '10000',
        codigo_metodo_pago: 'EFECTIVO',
        concepto_descripcion: 'Venta mostrador',
        confianza: 0.92,
        requiere_revision: false,
        advertencia: null,
      }),
    );

    expect(borrador.tipoMovimiento).toBe('INGRESO');
    expect(borrador.montoOperacion).toBe('10000.00');
    expect(borrador.codigoMetodoPago).toBe('EFECTIVO');
    expect(borrador.esConfiable()).toBe(true);
    expect(borrador.requiereRevision).toBe(false);
  });

  it('limpia fences markdown ```json y marca revisión si confianza < 0.80', () => {
    const raw = `\`\`\`json
    {
      "tipo_movimiento": "INGRESO",
      "monto_operacion": "8500.5",
      "codigo_metodo_pago": "QR_TRANSFERENCIA",
      "concepto_descripcion": "Cobro QR",
      "confianza": 0.72,
      "requiere_revision": false,
      "advertencia": null
    }
    \`\`\``;

    const borrador = parsearRespuestaBorradorGemini(raw);
    expect(borrador.montoOperacion).toBe('8500.50');
    expect(borrador.esConfiable()).toBe(false);
    expect(borrador.requiereRevision).toBe(true);
    expect(borrador.advertencia).toContain('Confianza moderada');
  });

  it('marca revisión obligatoria cuando un EGRESO viene sin concepto', () => {
    const borrador = parsearRespuestaBorradorGemini(
      JSON.stringify({
        tipo_movimiento: 'EGRESO',
        monto_operacion: '2500.00',
        codigo_metodo_pago: 'EFECTIVO',
        concepto_descripcion: '   ',
        confianza: 0.95,
        requiere_revision: false,
        advertencia: null,
      }),
    );

    expect(borrador.requiereRevision).toBe(true);
    expect(borrador.advertencia).toContain('motivo obligatorio del egreso');
  });

  it('suma múltiples productos determinísticamente en 1 medio ignorando sumas erróneas de la IA', () => {
    const propuesta = parsearRespuestaCargaGemini(
      JSON.stringify({
        tipo_movimiento: 'INGRESO',
        monto_operacion: '9999.00',
        codigo_metodo_pago: 'QR_TRANSFERENCIA',
        concepto_descripcion: 'Venta varios',
        confianza: 0.95,
        requiere_revision: false,
        advertencia: null,
        items_detectados: [
          {
            descripcion: 'Producto 1',
            cantidad: 1,
            precio_unitario: '1000',
            codigo_metodo_pago: null,
          },
          {
            descripcion: 'Producto 2',
            cantidad: 1,
            precio_unitario: '2000',
            codigo_metodo_pago: null,
          },
          {
            descripcion: 'Producto 3',
            cantidad: 1,
            precio_unitario: '5000',
            codigo_metodo_pago: null,
          },
        ],
        pagos_divididos: [],
      }),
    );

    expect(propuesta.itemsDetectados).toHaveLength(3);
    expect(propuesta.totalItemsCalculado).toBe('8000.00');
    expect(propuesta.borradores).toHaveLength(1);
    expect(propuesta.borradorPrincipal.montoOperacion).toBe('8000.00');
    expect(propuesta.borradorPrincipal.codigoMetodoPago).toBe(
      'QR_TRANSFERENCIA',
    );
    expect(propuesta.borradorPrincipal.conceptoDescripcion).toContain(
      'Producto 1',
    );
  });

  it('calcula subtotales exactos cuando hay cantidades mayores a 1', () => {
    const propuesta = parsearRespuestaCargaGemini(
      JSON.stringify({
        tipo_movimiento: 'INGRESO',
        monto_operacion: '0.00',
        codigo_metodo_pago: 'TARJETA',
        concepto_descripcion: null,
        confianza: 0.96,
        requiere_revision: false,
        advertencia: null,
        items_detectados: [
          {
            descripcion: 'Coca Cola',
            cantidad: 2,
            precio_unitario: '3500.00',
            codigo_metodo_pago: null,
          },
          {
            descripcion: 'Alfajor',
            cantidad: 3,
            precio_unitario: '1200.00',
            codigo_metodo_pago: null,
          },
        ],
        pagos_divididos: [],
      }),
    );

    expect(propuesta.itemsDetectados[0]?.subtotal).toBe('7000.00');
    expect(propuesta.itemsDetectados[1]?.subtotal).toBe('3600.00');
    expect(propuesta.totalItemsCalculado).toBe('10600.00');
    expect(propuesta.borradorPrincipal.montoOperacion).toBe('10600.00');
    expect(propuesta.borradorPrincipal.codigoMetodoPago).toBe('TARJETA');
  });

  it('separa borradores automáticamente cuando distintos productos usan distintos medios de pago (RN-02)', () => {
    const propuesta = parsearRespuestaCargaGemini(
      JSON.stringify({
        tipo_movimiento: 'INGRESO',
        monto_operacion: '0.00',
        codigo_metodo_pago: 'EFECTIVO',
        concepto_descripcion: null,
        confianza: 0.93,
        requiere_revision: false,
        advertencia: null,
        items_detectados: [
          {
            descripcion: 'Pan',
            cantidad: 1,
            precio_unitario: '1000.00',
            codigo_metodo_pago: 'QR_TRANSFERENCIA',
          },
          {
            descripcion: 'Leche',
            cantidad: 1,
            precio_unitario: '2000.00',
            codigo_metodo_pago: 'QR_TRANSFERENCIA',
          },
          {
            descripcion: 'Carne',
            cantidad: 1,
            precio_unitario: '5000.00',
            codigo_metodo_pago: 'EFECTIVO',
          },
        ],
        pagos_divididos: [],
      }),
    );

    expect(propuesta.totalItemsCalculado).toBe('8000.00');
    expect(propuesta.esPagoMixtoDividido).toBe(false);
    expect(propuesta.borradores).toHaveLength(2);
    expect(propuesta.borradores[0]?.codigoMetodoPago).toBe('QR_TRANSFERENCIA');
    expect(propuesta.borradores[0]?.montoOperacion).toBe('3000.00');
    expect(propuesta.borradores[1]?.codigoMetodoPago).toBe('EFECTIVO');
    expect(propuesta.borradores[1]?.montoOperacion).toBe('5000.00');
  });

  it('resuelve pagos mixtos calculando "el resto" determinísticamente y concilia en $ 0,00', () => {
    const propuesta = parsearRespuestaCargaGemini(
      JSON.stringify({
        tipo_movimiento: 'INGRESO',
        monto_operacion: '8000.00',
        codigo_metodo_pago: 'QR_TRANSFERENCIA',
        concepto_descripcion: null,
        confianza: 0.94,
        requiere_revision: false,
        advertencia: null,
        items_detectados: [
          {
            descripcion: 'Pan',
            cantidad: 1,
            precio_unitario: '2000.00',
            codigo_metodo_pago: null,
          },
          {
            descripcion: 'Leche',
            cantidad: 1,
            precio_unitario: '1000.00',
            codigo_metodo_pago: null,
          },
          {
            descripcion: 'Carne',
            cantidad: 1,
            precio_unitario: '5000.00',
            codigo_metodo_pago: null,
          },
        ],
        pagos_divididos: [
          {
            codigo_metodo_pago: 'QR_TRANSFERENCIA',
            monto: '5000.00',
            es_resto: false,
          },
          {
            codigo_metodo_pago: 'EFECTIVO',
            monto: '0.00',
            es_resto: true,
          },
        ],
      }),
    );

    expect(propuesta.esPagoMixtoDividido).toBe(true);
    expect(propuesta.totalItemsCalculado).toBe('8000.00');
    expect(propuesta.advertenciaConciliacion).toBeNull();
    expect(propuesta.borradores).toHaveLength(2);
    expect(propuesta.borradores[0]?.codigoMetodoPago).toBe('QR_TRANSFERENCIA');
    expect(propuesta.borradores[0]?.montoOperacion).toBe('5000.00');
    expect(propuesta.borradores[1]?.codigoMetodoPago).toBe('EFECTIVO');
    expect(propuesta.borradores[1]?.montoOperacion).toBe('3000.00');
  });

  it('alerta y exige revisión si la suma de pagos mixtos no coincide con los productos', () => {
    const propuesta = parsearRespuestaCargaGemini(
      JSON.stringify({
        tipo_movimiento: 'INGRESO',
        monto_operacion: '8000.00',
        codigo_metodo_pago: 'QR_TRANSFERENCIA',
        concepto_descripcion: null,
        confianza: 0.94,
        requiere_revision: false,
        advertencia: null,
        items_detectados: [
          {
            descripcion: 'Compra general',
            cantidad: 1,
            precio_unitario: '8000.00',
            codigo_metodo_pago: null,
          },
        ],
        pagos_divididos: [
          {
            codigo_metodo_pago: 'QR_TRANSFERENCIA',
            monto: '5000.00',
            es_resto: false,
          },
          {
            codigo_metodo_pago: 'EFECTIVO',
            monto: '2000.00',
            es_resto: false,
          },
        ],
      }),
    );

    expect(propuesta.advertenciaConciliacion).toContain('no coincide');
    expect(propuesta.advertenciaConciliacion).toContain('1000.00');
    expect(propuesta.borradores.every((b) => b.requiereRevision)).toBe(true);
  });

  it('respetando límite de concepto <= 300 caracteres incluso con 15 productos', () => {
    const items = Array.from({ length: 15 }, (_, idx) => ({
      descripcion: `Producto supermercado número ${idx + 1}`,
      cantidad: 1,
      precio_unitario: '1000.00',
      codigo_metodo_pago: null,
    }));

    const propuesta = parsearRespuestaCargaGemini(
      JSON.stringify({
        tipo_movimiento: 'INGRESO',
        monto_operacion: '0.00',
        codigo_metodo_pago: 'EFECTIVO',
        concepto_descripcion: null,
        confianza: 0.95,
        requiere_revision: false,
        advertencia: null,
        items_detectados: items,
        pagos_divididos: [],
      }),
    );

    expect(propuesta.totalItemsCalculado).toBe('15000.00');
    const concepto = propuesta.borradorPrincipal.conceptoDescripcion ?? '';
    expect(concepto.length).toBeLessThanOrEqual(300);
    expect(concepto).toContain('15 ítems');
  });

  it('rechaza JSON malformado o monto no numérico', () => {
    expect(() => parsearRespuestaCargaGemini('no es json')).toThrow();
    expect(() =>
      parsearRespuestaCargaGemini(
        JSON.stringify({
          tipo_movimiento: 'INGRESO',
          monto_operacion: '$10.000,00',
          codigo_metodo_pago: 'EFECTIVO',
          concepto_descripcion: 'Venta',
          confianza: 0.9,
          requiere_revision: false,
          advertencia: null,
        }),
      ),
    ).toThrow();
  });

  it('degrada con CopilotoIANoDisponibleError cuando falta GEMINI_API_KEY', async () => {
    const adaptador = new AdaptadorGeminiIA({ apiKey: '' });

    await expect(
      adaptador.interpretarTextoOVoz({ texto: 'Venta 1000' }),
    ).rejects.toThrow(CopilotoIANoDisponibleError);

    await expect(
      adaptador.leerComprobante({
        imagenBase64: 'ZmFrZV9pbWFnZV9kYXRh',
        mimeType: 'image/png',
      }),
    ).rejects.toThrow(CopilotoIANoDisponibleError);
  });

  it('parsea respuesta de comprobante con metadatos y marca revisión en tickets borrosos', () => {
    const propuesta = parsearRespuestaComprobanteGemini(
      JSON.stringify({
        tipo_movimiento: 'INGRESO',
        monto_operacion: '14500.00',
        codigo_metodo_pago: 'QR_TRANSFERENCIA',
        concepto_descripcion: 'Transferencia Mercado Pago · Juan Perez',
        confianza: 0.96,
        requiere_revision: false,
        advertencia: null,
        items_detectados: [],
        pagos_divididos: [],
        metadatos_comprobante: {
          fecha_detectada: '28/11/2026 15:10',
          emisor_o_referencia: 'Mercado Pago · Juan Perez',
          numero_comprobante: '#984512',
        },
      }),
    );

    expect(propuesta.borradorPrincipal.montoOperacion).toBe('14500.00');
    expect(propuesta.borradorPrincipal.codigoMetodoPago).toBe('QR_TRANSFERENCIA');
    expect(propuesta.metadatosComprobante?.numero_comprobante).toBe('#984512');
    expect(propuesta.borradorPrincipal.esConfiable()).toBe(true);

    const borroso = parsearRespuestaComprobanteGemini(
      JSON.stringify({
        tipo_movimiento: 'INGRESO',
        monto_operacion: '0.00',
        codigo_metodo_pago: 'EFECTIVO',
        concepto_descripcion: 'Ticket ilegible',
        confianza: 0.3,
        requiere_revision: true,
        advertencia: 'Imagen borrosa: verificá el importe.',
        items_detectados: [],
        pagos_divididos: [],
        metadatos_comprobante: null,
      }),
    );

    expect(borroso.borradorPrincipal.requiereRevision).toBe(true);
    expect(borroso.borradorPrincipal.esConfiable()).toBe(false);
    expect(borroso.metadatosComprobante).toBeNull();
  });

  it('parsea respuesta del Asistente Operativo 24/7 y degrada sin API key', async () => {
    const diag = parsearRespuestaDiagnosticoGemini(
      JSON.stringify({
        respuesta_operativa:
          'Pedí captura del débito y registrá el parte antes de cerrar.',
        posibles_causas_descuadre: [
          'Movimiento de $12500 en EFECTIVO con concepto "Transferencia Mesa 3".',
        ],
        borrador_incidencia: {
          categoria_incidencia: 'POSNET',
          detalle_incidencia:
            'Corte intermitente de posnet en Caja #1 con cobro de $12.500.',
        },
      }),
    );

    expect(diag.esValido()).toBe(true);
    expect(diag.posiblesCausasDescuadre).toHaveLength(1);
    expect(diag.borradorIncidencia?.categoria_incidencia).toBe('POSNET');

    const adaptador = new AdaptadorGeminiIA({ apiKey: '' });
    await expect(
      adaptador.asistirOperacion24x7({
        consulta: 'Se cortó el posnet',
        contextoTurno: {
          numeroCaja: 1,
          nombreComercio: 'ArqueoCaja',
          operadorNombre: 'Cajero',
          fondoInicialEfectivo: '15000.00',
          multiploRedondeoEfectivo: '0.00',
          subtotalesPorMetodo: [],
          ultimosMovimientos: [],
        },
      }),
    ).rejects.toThrow(CopilotoIANoDisponibleError);
  });
});

import type { CategoriaIncidencia } from '../../domain/entities/IncidenciaTurno.js';
import type { CodigoMetodoPago } from '../../domain/entities/MetodoPago.js';
import type { TipoMovimiento } from '../../domain/entities/MovimientoCaja.js';
import { Dinero } from '../../domain/value-objects/Dinero.js';

export interface EntradaTextoVozIA {
  texto?: string;
  audioBase64?: string;
  audioMimeType?: string;
}

export interface EntradaImagenComprobanteIA {
  imagenBase64: string;
  mimeType: string;
  notaOpcional?: string;
}

export interface ContextoTurnoAsistenteIA {
  numeroCaja: number;
  nombreComercio: string;
  operadorNombre: string;
  fondoInicialEfectivo: string;
  multiploRedondeoEfectivo: string;
  subtotalesPorMetodo: Array<{
    codigoMetodo: string;
    montoEsperado: string;
  }>;
  ultimosMovimientos: Array<{
    tipoMovimiento: TipoMovimiento;
    codigoMetodoPago: string;
    montoOperacion: string;
    conceptoDescripcion: string | null;
    origenCarga: string;
    estadoMovimiento: string;
    fechaHoraRegistro: string;
  }>;
}

export interface EntradaAsistenteOperativoIA {
  consulta: string;
  contextoTurno: ContextoTurnoAsistenteIA;
}

export interface BorradorIncidenciaIADTO {
  categoria_incidencia: CategoriaIncidencia;
  detalle_incidencia: string;
}

export interface DiagnosticoGuardiaDTO {
  respuesta_operativa: string;
  posibles_causas_descuadre: string[];
  borrador_incidencia: BorradorIncidenciaIADTO | null;
}

/**
 * DTO devuelto por el Asistente Operativo 24/7 (Issue #10 · RF-08, RN-09, RN-10).
 * Solo lectura y orientación; la incidencia solo se persiste si el operador confirma.
 */
export class DiagnosticoGuardia {
  readonly respuestaOperativa: string;
  readonly posiblesCausasDescuadre: string[];
  readonly borradorIncidencia: BorradorIncidenciaIADTO | null;

  constructor(props: {
    respuestaOperativa: string;
    posiblesCausasDescuadre?: string[];
    borradorIncidencia?: BorradorIncidenciaIADTO | null;
  }) {
    this.respuestaOperativa = props.respuestaOperativa.trim();
    this.posiblesCausasDescuadre = (props.posiblesCausasDescuadre ?? [])
      .map((c) => c.trim())
      .filter(Boolean);
    this.borradorIncidencia = props.borradorIncidencia
      ? {
          categoria_incidencia: props.borradorIncidencia.categoria_incidencia,
          detalle_incidencia: props.borradorIncidencia.detalle_incidencia.trim(),
        }
      : null;
  }

  esValido(): boolean {
    return this.respuestaOperativa.length > 0;
  }

  aDTO(): DiagnosticoGuardiaDTO {
    return {
      respuesta_operativa: this.respuestaOperativa,
      posibles_causas_descuadre: this.posiblesCausasDescuadre,
      borrador_incidencia: this.borradorIncidencia,
    };
  }
}

export interface MetadatosComprobanteIADTO {
  fecha_detectada: string | null;
  emisor_o_referencia: string | null;
  numero_comprobante: string | null;
}

export interface ItemDetectadoIADTO {
  descripcion: string;
  cantidad: number;
  precio_unitario: string;
  subtotal: string;
  codigo_metodo_pago: CodigoMetodoPago | null;
}

export interface ItemDetectadoCrudoIA {
  descripcion: string;
  cantidad: number;
  precio_unitario: string;
  codigo_metodo_pago?: CodigoMetodoPago | null;
}

export interface PagoDivididoCrudoIA {
  codigo_metodo_pago: CodigoMetodoPago;
  monto: string;
  es_resto?: boolean;
}

export interface ExtraccionCargaCrudaIA {
  tipoMovimiento: TipoMovimiento;
  montoOperacion: string;
  codigoMetodoPago: CodigoMetodoPago;
  conceptoDescripcion: string | null;
  confianza: number;
  requiereRevision: boolean;
  advertencia: string | null;
  itemsDetectados?: ItemDetectadoCrudoIA[];
  pagosDivididos?: PagoDivididoCrudoIA[];
  metadatosComprobante?: MetadatosComprobanteIADTO | null;
}

export interface BorradorMovimientoProps {
  tipoMovimiento: TipoMovimiento;
  montoOperacion: string;
  codigoMetodoPago: CodigoMetodoPago;
  conceptoDescripcion: string | null;
  confianza: number;
  requiereRevision: boolean;
  advertencia: string | null;
}

export interface BorradorMovimientoDTO {
  tipo_movimiento: TipoMovimiento;
  monto_operacion: string;
  codigo_metodo_pago: CodigoMetodoPago;
  concepto_descripcion: string | null;
  confianza: number;
  requiere_revision: boolean;
  advertencia: string | null;
  es_confiable: boolean;
}

export interface InterpretarMovimientoResultadoDTO {
  borrador: BorradorMovimientoDTO;
  borradores: BorradorMovimientoDTO[];
  items_detectados: ItemDetectadoIADTO[];
  total_items_calculado: string | null;
  advertencia_conciliacion: string | null;
  es_pago_mixto_dividido: boolean;
  metadatos_comprobante?: MetadatosComprobanteIADTO | null;
  respuesta_asistente: string;
}

/**
 * DTO de dominio/aplicación devuelto por el Copiloto IA (RN-09).
 * Nunca impacta el libro contable hasta confirmación humana explícita.
 */
export class BorradorMovimiento {
  readonly tipoMovimiento: TipoMovimiento;
  readonly montoOperacion: string;
  readonly codigoMetodoPago: CodigoMetodoPago;
  readonly conceptoDescripcion: string | null;
  readonly confianza: number;
  readonly requiereRevision: boolean;
  readonly advertencia: string | null;

  constructor(props: BorradorMovimientoProps) {
    this.tipoMovimiento = props.tipoMovimiento;
    this.montoOperacion = Dinero.desde(props.montoOperacion).aString();
    this.codigoMetodoPago = props.codigoMetodoPago;
    this.conceptoDescripcion = props.conceptoDescripcion?.trim() || null;
    this.confianza = Math.max(0, Math.min(1, Number(props.confianza.toFixed(2))));
    this.requiereRevision = props.requiereRevision;
    this.advertencia = props.advertencia?.trim() || null;
  }

  esValido(): boolean {
    try {
      const monto = Dinero.desde(this.montoOperacion);
      if (monto.esNegativo()) return false;
      return (
        (this.tipoMovimiento === 'INGRESO' || this.tipoMovimiento === 'EGRESO') &&
        (this.codigoMetodoPago === 'EFECTIVO' ||
          this.codigoMetodoPago === 'QR_TRANSFERENCIA' ||
          this.codigoMetodoPago === 'TARJETA')
      );
    } catch {
      return false;
    }
  }

  esConfiable(): boolean {
    return this.confianza >= 0.8 && !this.requiereRevision;
  }

  aDTO(): BorradorMovimientoDTO {
    return {
      tipo_movimiento: this.tipoMovimiento,
      monto_operacion: this.montoOperacion,
      codigo_metodo_pago: this.codigoMetodoPago,
      concepto_descripcion: this.conceptoDescripcion,
      confianza: this.confianza,
      requiere_revision: this.requiereRevision,
      advertencia: this.advertencia,
      es_confiable: this.esConfiable(),
    };
  }
}

export interface PropuestaCargaIAProps {
  borradores: BorradorMovimiento[];
  itemsDetectados: ItemDetectadoIADTO[];
  totalItemsCalculado: string | null;
  advertenciaConciliacion: string | null;
  esPagoMixtoDividido: boolean;
  metadatosComprobante?: MetadatosComprobanteIADTO | null;
}

/**
 * Propuesta consolidada por el motor determinístico (RN-02, RN-09, RNF-01).
 * Puede contener uno o más borradores cuando intervienen distintos medios de pago.
 */
export class PropuestaCargaIA {
  readonly borradores: BorradorMovimiento[];
  readonly itemsDetectados: ItemDetectadoIADTO[];
  readonly totalItemsCalculado: string | null;
  readonly advertenciaConciliacion: string | null;
  readonly esPagoMixtoDividido: boolean;
  readonly metadatosComprobante: MetadatosComprobanteIADTO | null;

  constructor(props: PropuestaCargaIAProps) {
    this.borradores = props.borradores;
    this.itemsDetectados = props.itemsDetectados;
    this.totalItemsCalculado = props.totalItemsCalculado;
    this.advertenciaConciliacion = props.advertenciaConciliacion?.trim() || null;
    this.esPagoMixtoDividido = props.esPagoMixtoDividido;
    this.metadatosComprobante = props.metadatosComprobante ?? null;
  }

  get borradorPrincipal(): BorradorMovimiento {
    return this.borradores[0]!;
  }

  esValida(): boolean {
    return (
      this.borradores.length > 0 && this.borradores.every((b) => b.esValido())
    );
  }
}

const MAX_CONCEPTO_LEN = 280;

function formatearCantidadResumen(cantidad: number): string {
  if (Number.isInteger(cantidad)) return String(cantidad);
  return String(Number(cantidad.toFixed(3)));
}

export function resumirConceptoItems(
  tipo: TipoMovimiento,
  items: Array<{ descripcion: string; cantidad: number }>,
  prefijoExtra?: string,
): string {
  const base =
    prefijoExtra?.trim() || (tipo === 'INGRESO' ? 'Venta' : 'Compra / Egreso');
  if (items.length === 0) {
    return base.slice(0, MAX_CONCEPTO_LEN);
  }

  const encabezado = `${base} (${items.length} ${items.length === 1 ? 'ítem' : 'ítems'}): `;
  const etiquetas = items.map((it) => {
    const desc = it.descripcion.trim() || 'Producto';
    return it.cantidad === 1
      ? desc
      : `${formatearCantidadResumen(it.cantidad)}x ${desc}`;
  });

  const incluidas: string[] = [];
  for (let i = 0; i < etiquetas.length; i += 1) {
    const etiqueta = etiquetas[i]!;
    const restantes = etiquetas.length - (i + 1);
    const sufijo = restantes > 0 ? `, ... (+${restantes} más)` : '';
    const candidato =
      encabezado + [...incluidas, etiqueta].join(', ') + sufijo;

    if (candidato.length <= MAX_CONCEPTO_LEN) {
      incluidas.push(etiqueta);
    } else {
      break;
    }
  }

  if (incluidas.length === 0) {
    const primera = etiquetas[0]!;
    const maxDesc = Math.max(10, MAX_CONCEPTO_LEN - encabezado.length - 3);
    return `${encabezado}${primera.slice(0, maxDesc)}...`.slice(
      0,
      MAX_CONCEPTO_LEN,
    );
  }

  const sobran = etiquetas.length - incluidas.length;
  const resultado =
    sobran > 0
      ? `${encabezado}${incluidas.join(', ')}, ... (+${sobran} más)`
      : `${encabezado}${incluidas.join(', ')}`;

  return resultado.slice(0, MAX_CONCEPTO_LEN);
}

function construirBorradorConReglas(params: {
  tipoMovimiento: TipoMovimiento;
  monto: Dinero;
  codigoMetodoPago: CodigoMetodoPago;
  conceptoDescripcion: string | null;
  confianza: number;
  requiereRevisionBase: boolean;
  advertenciaBase: string | null;
}): BorradorMovimiento {
  let requiereRevision = params.requiereRevisionBase;
  let advertencia = params.advertenciaBase?.trim() || null;

  if (params.confianza < 0.8) {
    requiereRevision = true;
    advertencia =
      advertencia ??
      'Confianza moderada: verificá los campos antes de confirmar.';
  }

  if (params.monto.esCero()) {
    requiereRevision = true;
    advertencia =
      advertencia ?? 'No se detectó un importe claro: completá el monto.';
  }

  if (params.tipoMovimiento === 'EGRESO' && !params.conceptoDescripcion?.trim()) {
    requiereRevision = true;
    advertencia =
      advertencia ??
      'Falta detallar el motivo obligatorio del egreso (RN-06).';
  }

  return new BorradorMovimiento({
    tipoMovimiento: params.tipoMovimiento,
    montoOperacion: params.monto.aString(),
    codigoMetodoPago: params.codigoMetodoPago,
    conceptoDescripcion: params.conceptoDescripcion,
    confianza: params.confianza,
    requiereRevision,
    advertencia,
  });
}

/**
 * Capa 1 (Núcleo Determinístico · RNF-01, RN-02, RN-09):
 * A partir de los ítems/pagos extraídos por la IA, calcula subtotales y totales con decimal.js,
 * separa automáticamente por método de pago y verifica conciliación entre productos y pagos.
 */
export function construirPropuestaCargaDeterministica(
  extraccion: ExtraccionCargaCrudaIA,
): PropuestaCargaIA {
  const itemsCalculados: ItemDetectadoIADTO[] = [];
  let totalItems = Dinero.cero();

  for (const crudo of extraccion.itemsDetectados ?? []) {
    if (!Number.isFinite(crudo.cantidad) || crudo.cantidad <= 0) {
      continue;
    }
    const precioUnit = Dinero.desde(crudo.precio_unitario);
    if (precioUnit.esNegativo()) {
      continue;
    }
    const subtotal = precioUnit.multiplicar(crudo.cantidad);
    totalItems = totalItems.sumar(subtotal);

    itemsCalculados.push({
      descripcion: crudo.descripcion.trim() || 'Producto',
      cantidad: Number(crudo.cantidad.toFixed(3)),
      precio_unitario: precioUnit.aString(),
      subtotal: subtotal.aString(),
      codigo_metodo_pago: crudo.codigo_metodo_pago ?? null,
    });
  }

  const tieneItems = itemsCalculados.length > 0;
  const totalItemsStr = tieneItems ? totalItems.aString() : null;
  const pagosCrudos = extraccion.pagosDivididos ?? [];

  // Caso 1: Pago mixto / dividido explícito entre medios de pago
  if (pagosCrudos.length > 0) {
    const montoCrudo = Dinero.desde(extraccion.montoOperacion);
    const totalReferencia = tieneItems ? totalItems : montoCrudo;

    const ordenMetodos: CodigoMetodoPago[] = [];
    const montosPorMetodo = new Map<CodigoMetodoPago, Dinero>();
    let sumaFijos = Dinero.cero();
    const pagosResto: PagoDivididoCrudoIA[] = [];

    const acumularMetodo = (metodo: CodigoMetodoPago, importe: Dinero) => {
      if (!montosPorMetodo.has(metodo)) {
        ordenMetodos.push(metodo);
        montosPorMetodo.set(metodo, Dinero.cero());
      }
      montosPorMetodo.set(metodo, montosPorMetodo.get(metodo)!.sumar(importe));
    };

    for (const pago of pagosCrudos) {
      if (pago.es_resto) {
        pagosResto.push(pago);
        if (!montosPorMetodo.has(pago.codigo_metodo_pago)) {
          ordenMetodos.push(pago.codigo_metodo_pago);
          montosPorMetodo.set(pago.codigo_metodo_pago, Dinero.cero());
        }
        continue;
      }

      const montoPago = Dinero.desde(pago.monto);
      if (montoPago.esNegativo()) continue;
      sumaFijos = sumaFijos.sumar(montoPago);
      acumularMetodo(pago.codigo_metodo_pago, montoPago);
    }

    let advertenciaConciliacion: string | null = null;
    let requiereRevisionExtra = false;

    if (pagosResto.length > 0) {
      const restante = totalReferencia.restar(sumaFijos);
      if (restante.menorOIgualQue(Dinero.cero())) {
        requiereRevisionExtra = true;
        advertenciaConciliacion =
          'Los importes indicados ya alcanzan o superan el total de productos; revisá el saldo restante.';
      } else {
        acumularMetodo(pagosResto[0]!.codigo_metodo_pago, restante);
      }

      if (pagosResto.length > 1) {
        requiereRevisionExtra = true;
        advertenciaConciliacion =
          'Se detectó más de un medio de pago marcado como "resto"; verificá los montos.';
      }
    }

    let sumaPagos = Dinero.cero();
    for (const monto of montosPorMetodo.values()) {
      sumaPagos = sumaPagos.sumar(monto);
    }

    if (tieneItems && !sumaPagos.igualA(totalItems)) {
      const diferencia = sumaPagos.restar(totalItems).absoluto();
      requiereRevisionExtra = true;
      advertenciaConciliacion =
        advertenciaConciliacion ??
        `El total de productos ($ ${totalItems.aString()}) no coincide con la suma de los medios de pago ($ ${sumaPagos.aString()}, dif. $ ${diferencia.aString()}).`;
    }

    if (ordenMetodos.length > 0) {
      const conceptoMixto = tieneItems
        ? resumirConceptoItems(
            extraccion.tipoMovimiento,
            itemsCalculados,
            ordenMetodos.length > 1 ? 'Pago mixto' : undefined,
          )
        : extraccion.conceptoDescripcion;

      const borradores = ordenMetodos.map((metodo) =>
        construirBorradorConReglas({
          tipoMovimiento: extraccion.tipoMovimiento,
          monto: montosPorMetodo.get(metodo)!,
          codigoMetodoPago: metodo,
          conceptoDescripcion: conceptoMixto,
          confianza: extraccion.confianza,
          requiereRevisionBase:
            extraccion.requiereRevision || requiereRevisionExtra,
          advertenciaBase:
            advertenciaConciliacion ?? extraccion.advertencia,
        }),
      );

      return new PropuestaCargaIA({
        borradores,
        itemsDetectados: itemsCalculados,
        totalItemsCalculado: totalItemsStr,
        advertenciaConciliacion,
        esPagoMixtoDividido: true,
        metadatosComprobante: extraccion.metadatosComprobante ?? null,
      });
    }
  }

  // Caso 2: Lista de ítems agrupada automáticamente por método de pago (RN-02)
  if (tieneItems) {
    const ordenMetodos: CodigoMetodoPago[] = [];
    const grupos = new Map<
      CodigoMetodoPago,
      { total: Dinero; items: ItemDetectadoIADTO[] }
    >();

    for (const item of itemsCalculados) {
      const metodo = item.codigo_metodo_pago ?? extraccion.codigoMetodoPago;
      if (!grupos.has(metodo)) {
        ordenMetodos.push(metodo);
        grupos.set(metodo, { total: Dinero.cero(), items: [] });
      }
      const grupo = grupos.get(metodo)!;
      grupo.total = grupo.total.sumar(Dinero.desde(item.subtotal));
      grupo.items.push(item);
    }

    const borradores = ordenMetodos.map((metodo) => {
      const grupo = grupos.get(metodo)!;
      return construirBorradorConReglas({
        tipoMovimiento: extraccion.tipoMovimiento,
        monto: grupo.total,
        codigoMetodoPago: metodo,
        conceptoDescripcion: resumirConceptoItems(
          extraccion.tipoMovimiento,
          grupo.items,
        ),
        confianza: extraccion.confianza,
        requiereRevisionBase: extraccion.requiereRevision,
        advertenciaBase: extraccion.advertencia,
      });
    });

    return new PropuestaCargaIA({
      borradores,
      itemsDetectados: itemsCalculados,
      totalItemsCalculado: totalItemsStr,
      advertenciaConciliacion: null,
      esPagoMixtoDividido: false,
      metadatosComprobante: extraccion.metadatosComprobante ?? null,
    });
  }

  // Caso 3: Movimiento simple (sin listado de ítems)
  const borradorUnico = construirBorradorConReglas({
    tipoMovimiento: extraccion.tipoMovimiento,
    monto: Dinero.desde(extraccion.montoOperacion),
    codigoMetodoPago: extraccion.codigoMetodoPago,
    conceptoDescripcion: extraccion.conceptoDescripcion,
    confianza: extraccion.confianza,
    requiereRevisionBase: extraccion.requiereRevision,
    advertenciaBase: extraccion.advertencia,
  });

  return new PropuestaCargaIA({
    borradores: [borradorUnico],
    itemsDetectados: [],
    totalItemsCalculado: null,
    advertenciaConciliacion: null,
    esPagoMixtoDividido: false,
    metadatosComprobante: extraccion.metadatosComprobante ?? null,
  });
}

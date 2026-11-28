import { GoogleGenAI, Type, type Schema } from '@google/genai';
import { z } from 'zod';
import {
  construirPropuestaCargaDeterministica,
  DiagnosticoGuardia,
  type BorradorMovimiento,
  type EntradaAsistenteOperativoIA,
  type EntradaImagenComprobanteIA,
  type EntradaTextoVozIA,
  type PropuestaCargaIA,
} from '../../application/dto/CopilotoDTO.js';
import type { CopilotoIA } from '../../application/ports/out/CopilotoIA.js';
import { CopilotoIANoDisponibleError } from '../../domain/errors/DominioError.js';

const SYSTEM_INSTRUCTION_CARGA = `Sos el Copiloto IA de un comercio argentino de mostrador (supermercado / almacén).
Tu única tarea es interpretar una descripción de texto o audio de un cajero y extraer una estructura JSON fiel de la operación.

Reglas estrictas:
1. Modismos argentinos: "lucas" o "k" equivale a miles ("8 lucas y media" = "8500.00", "15k" = "15000.00", "1k" = "1000.00"); "mangos" o "pesos" = ARS.
2. Sentido contable:
   - INGRESO: venta, cobro, pagó un cliente, entró plata.
   - EGRESO: salió plata, pagué, proveedor, sodero, flete, retiro, gasto, compra de insumos, devolución al cliente.
3. Método de pago exacto (uno de los 3 códigos):
   - EFECTIVO: billetes, cash, en mano, cajón (default si no aclara un canal digital).
   - QR_TRANSFERENCIA: QR, transferencia, Mercado Pago, MP, alias, CBU, CVU, billetera virtual.
   - TARJETA: débito, crédito, posnet, tarjeta, Visa, Mastercard.
4. Múltiples productos / ítems (MUY IMPORTANTE — NO SUMES VOS, nuestro código calcula la suma exacta):
   - Si el operador menciona 2 o más productos, ítems o precios individuales (ej. "vendí productos de 1k, 2k y 5k por qr", "2 cocas de 3500 y pan 1800", "10 productos..."), completá el array "items_detectados" con cada uno:
     - descripcion: nombre del producto o genérico ("Producto 1", "Producto 2", etc. si solo dijo precios).
     - cantidad: número positivo (default 1 si dice "de 1k", "un pan", etc.).
     - precio_unitario: string decimal exacto con 2 decimales del precio UNITARIO (si dijo "2 cocas de 3500 cada una", cantidad=2 y precio_unitario="3500.00").
     - codigo_metodo_pago: método específico de ese ítem si pagó ítems por canales separados; si todos van al mismo canal o hay pago mixto global, podés poner null o el método correspondiente.
   - Si menciona un único importe global sin listado de productos (ej. "Realice una venta de 10k", "Salió 8500 en efectivo para el sodero"), devolvé items_detectados: [].
5. Pagos mixtos o divididos en varios medios:
   - Si el operador indica que el cliente dividió el pago entre medios distintos (ej. "pagó 5k por QR y 3k en efectivo", "pagó 5k por QR y el resto en efectivo"), completá "pagos_divididos" con cada tramo:
     - codigo_metodo_pago: código exacto del canal.
     - monto: string decimal exacto ("5000.00"). Si dice "el resto" / "la diferencia", poné "0.00" y es_resto: true.
     - es_resto: true solo cuando diga "el resto" o equivalente; si dio el monto explícito, false.
   - Si pagó todo por un solo medio (o no aclaró pago dividido), devolvé pagos_divididos: [].
6. monto_operacion: SIEMPRE string decimal exacto con 2 decimales (ej. "8500.00", sin signo "$" ni puntos de miles). En operaciones simples va el monto exacto; si no mencionó ningún monto o es completamente ambiguo, devolvé "0.00", requiere_revision=true y advertencia clara.
7. concepto_descripcion: descripción breve y clara en español rioplatense. En egresos es obligatorio sintetizar el motivo.
8. confianza: número entre 0 y 1 reflejando qué tan clara fue la instrucción.
9. Nunca inventes importes que no estén presentes en el mensaje o audio.`;

const BORRADOR_RESPONSE_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    tipo_movimiento: {
      type: Type.STRING,
      enum: ['INGRESO', 'EGRESO'],
    },
    monto_operacion: {
      type: Type.STRING,
    },
    codigo_metodo_pago: {
      type: Type.STRING,
      enum: ['EFECTIVO', 'QR_TRANSFERENCIA', 'TARJETA'],
    },
    concepto_descripcion: {
      type: Type.STRING,
      nullable: true,
    },
    confianza: {
      type: Type.NUMBER,
    },
    requiere_revision: {
      type: Type.BOOLEAN,
    },
    advertencia: {
      type: Type.STRING,
      nullable: true,
    },
    items_detectados: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          descripcion: { type: Type.STRING },
          cantidad: { type: Type.NUMBER },
          precio_unitario: { type: Type.STRING },
          codigo_metodo_pago: {
            type: Type.STRING,
            enum: ['EFECTIVO', 'QR_TRANSFERENCIA', 'TARJETA'],
            nullable: true,
          },
        },
        required: [
          'descripcion',
          'cantidad',
          'precio_unitario',
          'codigo_metodo_pago',
        ],
      },
    },
    pagos_divididos: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          codigo_metodo_pago: {
            type: Type.STRING,
            enum: ['EFECTIVO', 'QR_TRANSFERENCIA', 'TARJETA'],
          },
          monto: { type: Type.STRING },
          es_resto: { type: Type.BOOLEAN },
        },
        required: ['codigo_metodo_pago', 'monto', 'es_resto'],
      },
    },
  },
  required: [
    'tipo_movimiento',
    'monto_operacion',
    'codigo_metodo_pago',
    'concepto_descripcion',
    'confianza',
    'requiere_revision',
    'advertencia',
    'items_detectados',
    'pagos_divididos',
  ],
};

const itemGeminiSchema = z.object({
  descripcion: z
    .string()
    .trim()
    .max(120)
    .transform((v) => v || 'Producto'),
  cantidad: z.number().finite().positive().max(9999),
  precio_unitario: z
    .string()
    .trim()
    .regex(/^\d+(?:\.\d{1,2})?$/),
  codigo_metodo_pago: z
    .enum(['EFECTIVO', 'QR_TRANSFERENCIA', 'TARJETA'])
    .nullable()
    .optional(),
});

const pagoDivididoGeminiSchema = z.object({
  codigo_metodo_pago: z.enum(['EFECTIVO', 'QR_TRANSFERENCIA', 'TARJETA']),
  monto: z
    .string()
    .trim()
    .regex(/^\d+(?:\.\d{1,2})?$/),
  es_resto: z.boolean().optional().default(false),
});

const respuestaGeminiBorradorSchema = z.object({
  tipo_movimiento: z.enum(['INGRESO', 'EGRESO']),
  monto_operacion: z
    .string()
    .trim()
    .regex(/^\d+(?:\.\d{1,2})?$/),
  codigo_metodo_pago: z.enum(['EFECTIVO', 'QR_TRANSFERENCIA', 'TARJETA']),
  concepto_descripcion: z
    .string()
    .max(300)
    .nullable()
    .optional()
    .transform((v) => v?.trim() || null),
  confianza: z.number().min(0).max(1),
  requiere_revision: z.boolean(),
  advertencia: z
    .string()
    .max(300)
    .nullable()
    .optional()
    .transform((v) => v?.trim() || null),
  items_detectados: z.array(itemGeminiSchema).max(100).optional().default([]),
  pagos_divididos: z
    .array(pagoDivididoGeminiSchema)
    .max(10)
    .optional()
    .default([]),
});

const SYSTEM_INSTRUCTION_COMPROBANTE = `Sos el Copiloto IA de un comercio argentino de mostrador (supermercado / almacén).
Tu tarea es leer la imagen de un ticket fiscal, cupón de posnet, captura de transferencia bancaria/billetera virtual (Mercado Pago, Modo, Cuenta DNI, bancos) o factura/remito de proveedor, y devolver un JSON estructurado para armar un borrador de movimiento de caja.

Reglas estrictas:
1. Sentido contable (tipo_movimiento):
   - INGRESO: transferencia recibida en la cuenta del comercio, cobro por QR/Mercado Pago, cupón de venta POSNET/Payway/Fiserv, ticket emitido por nuestro comercio al cliente.
   - EGRESO: compra de mercadería/insumos a proveedor, boleta de servicio, pago realizado por el comercio, flete o gasto (si la nota del cajero lo aclara, priorizá su indicación).
2. Método de pago exacto (codigo_metodo_pago):
   - QR_TRANSFERENCIA: captura de Mercado Pago, Modo, transferencia CBU/CVU/alias, QR.
   - TARJETA: cupón de POSNET, Visa, Mastercard, Cabal, Amex, Débito, Crédito, Payway, Fiserv, Getnet.
   - EFECTIVO: ticket o recibo pagado en efectivo / contado.
3. monto_operacion: SIEMPRE el TOTAL final del comprobante como string decimal exacto con 2 decimales (ej. "14500.00", sin signo "$" ni separadores de miles). En formato argentino "$ 14.500,00" significa "14500.00".
4. items_detectados:
   - Si es un ticket/remito con ítems individuales perfectamente legibles cuyos subtotales suman limpiamente al total, podés listarlos.
   - Si es una captura de transferencia, cupón de tarjeta o ticket con impuestos/descuentos/percepciones complejas, dejá items_detectados: [] y colocá el TOTAL final exacto en monto_operacion.
5. pagos_divididos: dejar [] salvo que el comprobante muestre explícitamente dos medios de pago distintos.
6. metadatos_comprobante:
   - fecha_detectada: fecha y hora legible tal como figura (ej. "28/11/2026 15:10") o null.
   - emisor_o_referencia: comercio, banco, billetera, proveedor o remitente/destinatario (ej. "Mercado Pago · Juan Perez") o null.
   - numero_comprobante: número de operación, ticket, lote/cupón o factura o null.
7. Si la imagen está borrosa, cortada, muy oscura o no parece un comprobante válido: devolvé monto_operacion="0.00", confianza <= 0.4, requiere_revision=true y una advertencia clara en español rioplatense.
8. Nunca inventes importes que no estén visibles en la imagen.`;

const COMPROBANTE_RESPONSE_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    ...BORRADOR_RESPONSE_SCHEMA.properties,
    metadatos_comprobante: {
      type: Type.OBJECT,
      nullable: true,
      properties: {
        fecha_detectada: { type: Type.STRING, nullable: true },
        emisor_o_referencia: { type: Type.STRING, nullable: true },
        numero_comprobante: { type: Type.STRING, nullable: true },
      },
      required: [
        'fecha_detectada',
        'emisor_o_referencia',
        'numero_comprobante',
      ],
    },
  },
  required: [
    ...(BORRADOR_RESPONSE_SCHEMA.required ?? []),
    'metadatos_comprobante',
  ],
};

const metadatosComprobanteGeminiSchema = z
  .object({
    fecha_detectada: z
      .string()
      .max(60)
      .nullable()
      .optional()
      .transform((v) => v?.trim() || null),
    emisor_o_referencia: z
      .string()
      .max(160)
      .nullable()
      .optional()
      .transform((v) => v?.trim() || null),
    numero_comprobante: z
      .string()
      .max(80)
      .nullable()
      .optional()
      .transform((v) => v?.trim() || null),
  })
  .nullable()
  .optional()
  .transform((v) => v ?? null);

const respuestaGeminiComprobanteSchema = respuestaGeminiBorradorSchema.extend({
  metadatos_comprobante: metadatosComprobanteGeminiSchema,
});

const SYSTEM_INSTRUCTION_ASISTENTE_24X7 = `Sos el Asistente Operativo 24/7 de un comercio argentino de mostrador (disponible en cualquier turno: mañana, tarde o noche).
Tu única función es asesorar en modo SOLO LECTURA al cajero/operador ante fallas operativas (corte de posnet, transferencia QR pendiente/demorada, caída de red), detectar posibles causas de descuadre analizando los movimientos del turno provistos en el contexto y, cuando corresponda una constancia formal, sugerir un borrador editable de Parte de Incidencia (RN-10).

Reglas estrictas:
1. Idioma: español rioplatense, claro, práctico y accionable en pasos numerados breves.
2. Nunca modifiques saldos ni prometas que registraste algo en la caja o en la base de datos: dejá claro que el operador decide si guarda el Parte de Incidencia.
3. Si el usuario pregunta por un descuadre o diferencia de caja, revisá los movimientos enviados (especialmente conceptos que mencionen transferencia/QR pero estén cargados como EFECTIVO o viceversa, montos repetidos seguidos o egresos sospechosos) e informá hallazgos concretos en "posibles_causas_descuadre". Si no hay indicios en los movimientos, devolvé [].
4. Categorías válidas para borrador_incidencia:
   - POSNET: fallas de posnet/tarjeta, débitos sin cupón, cortes de terminal.
   - QR_PENDIENTE: transferencia no acreditada, demora de Mercado Pago/banco, comprobante pendiente.
   - DESCUADRE: sobrante o faltante detectado al revisar el turno.
   - SISTEMA: caída de internet, corte de luz, error de tickeadora/sistema.
   - OTRO: cualquier otro incidente operativo relevante.
5. Si es una consulta informativa simple que no requiere abrir incidencia (o es muy ambigua), podés devolver borrador_incidencia: null; ante fallas reales de cobro, descuadres o reclamos de clientes, SIEMPRE proponé un borrador_incidencia completo y claro (>= 15 caracteres).`;

const DIAGNOSTICO_RESPONSE_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    respuesta_operativa: { type: Type.STRING },
    posibles_causas_descuadre: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
    },
    borrador_incidencia: {
      type: Type.OBJECT,
      nullable: true,
      properties: {
        categoria_incidencia: {
          type: Type.STRING,
          enum: ['POSNET', 'QR_PENDIENTE', 'DESCUADRE', 'SISTEMA', 'OTRO'],
        },
        detalle_incidencia: { type: Type.STRING },
      },
      required: ['categoria_incidencia', 'detalle_incidencia'],
    },
  },
  required: [
    'respuesta_operativa',
    'posibles_causas_descuadre',
    'borrador_incidencia',
  ],
};

const respuestaGeminiDiagnosticoSchema = z.object({
  respuesta_operativa: z
    .string()
    .trim()
    .min(1)
    .max(2000),
  posibles_causas_descuadre: z
    .array(z.string().trim().max(300))
    .max(10)
    .optional()
    .default([]),
  borrador_incidencia: z
    .object({
      categoria_incidencia: z.enum([
        'POSNET',
        'QR_PENDIENTE',
        'DESCUADRE',
        'SISTEMA',
        'OTRO',
      ]),
      detalle_incidencia: z
        .string()
        .trim()
        .min(5)
        .max(1500),
    })
    .nullable()
    .optional()
    .transform((v) => v ?? null),
});

export const DEFAULT_MODELO_GEMINI = 'gemini-3.5-flash-lite';
export const DEFAULT_MODELO_FALLBACK_GEMINI = 'gemini-3.1-flash-lite';

export interface AdaptadorGeminiIAOptions {
  apiKey?: string;
  modelo?: string;
  modeloFallback?: string;
  timeoutMs?: number;
}

type GeminiPart =
  | { text: string }
  | { inlineData: { data: string; mimeType: string } };

function limpiarJsonMarkdown(rawText: string): string {
  const trimmed = rawText.trim();
  const match = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  return match?.[1] ? match[1].trim() : trimmed;
}

function describirErrorSeguro(error: unknown): string {
  if (error instanceof Error) {
    const withStatus = error as Error & { status?: number };
    const statusPrefix =
      typeof withStatus.status === 'number' ? `[${withStatus.status}] ` : '';
    const msg = error.message
      .replace(/key=[^&\s"']+/gi, 'key=[REDACTED]')
      .slice(0, 220);
    return `${statusPrefix}${error.name}: ${msg}`;
  }
  return 'Error desconocido al consultar Gemini API.';
}

/**
 * Parsea la salida estructurada de Gemini y delega en el núcleo determinístico
 * el cálculo de subtotales, totales y separación por medios de pago (RNF-01, RN-02, RN-09).
 */
export function parsearRespuestaCargaGemini(rawText: string): PropuestaCargaIA {
  const limpio = limpiarJsonMarkdown(rawText);
  if (!limpio) {
    throw new Error('Respuesta vacía de Gemini API.');
  }

  const parsedJson = JSON.parse(limpio) as unknown;
  const validado = respuestaGeminiBorradorSchema.parse(parsedJson);

  return construirPropuestaCargaDeterministica({
    tipoMovimiento: validado.tipo_movimiento,
    montoOperacion: validado.monto_operacion,
    codigoMetodoPago: validado.codigo_metodo_pago,
    conceptoDescripcion: validado.concepto_descripcion ?? null,
    confianza: validado.confianza,
    requiereRevision: validado.requiere_revision,
    advertencia: validado.advertencia ?? null,
    itemsDetectados: validado.items_detectados,
    pagosDivididos: validado.pagos_divididos,
  });
}

export function parsearRespuestaComprobanteGemini(
  rawText: string,
): PropuestaCargaIA {
  const limpio = limpiarJsonMarkdown(rawText);
  if (!limpio) {
    throw new Error('Respuesta vacía de Gemini API.');
  }

  const parsedJson = JSON.parse(limpio) as unknown;
  const validado = respuestaGeminiComprobanteSchema.parse(parsedJson);

  return construirPropuestaCargaDeterministica({
    tipoMovimiento: validado.tipo_movimiento,
    montoOperacion: validado.monto_operacion,
    codigoMetodoPago: validado.codigo_metodo_pago,
    conceptoDescripcion: validado.concepto_descripcion ?? null,
    confianza: validado.confianza,
    requiereRevision: validado.requiere_revision,
    advertencia: validado.advertencia ?? null,
    itemsDetectados: validado.items_detectados,
    pagosDivididos: validado.pagos_divididos,
    metadatosComprobante: validado.metadatos_comprobante,
  });
}

export function parsearRespuestaDiagnosticoGemini(
  rawText: string,
): DiagnosticoGuardia {
  const limpio = limpiarJsonMarkdown(rawText);
  if (!limpio) {
    throw new Error('Respuesta vacía de Gemini API.');
  }

  const parsedJson = JSON.parse(limpio) as unknown;
  const validado = respuestaGeminiDiagnosticoSchema.parse(parsedJson);

  return new DiagnosticoGuardia({
    respuestaOperativa: validado.respuesta_operativa,
    posiblesCausasDescuadre: validado.posibles_causas_descuadre,
    borradorIncidencia: validado.borrador_incidencia,
  });
}

/**
 * Helper de compatibilidad que devuelve el borrador principal validado.
 */
export function parsearRespuestaBorradorGemini(
  rawText: string,
): BorradorMovimiento {
  return parsearRespuestaCargaGemini(rawText).borradorPrincipal;
}

/**
 * Patrón GoF Adapter (RN-09, R2, R3):
 * Adapta el SDK oficial @google/genai detrás del puerto CopilotoIA con Structured Outputs,
 * validación Zod, fallback automático ante 503/429 y timeout máximo de 8s.
 */
export class AdaptadorGeminiIA implements CopilotoIA {
  private readonly ai: GoogleGenAI | null;
  private readonly modelo: string;
  private readonly modeloFallback: string | null;
  private readonly timeoutMs: number;

  constructor(options: AdaptadorGeminiIAOptions) {
    const key = options.apiKey?.trim();
    this.ai = key
      ? new GoogleGenAI({ apiKey: key, httpOptions: { apiVersion: 'v1beta' } })
      : null;
    this.modelo = options.modelo?.trim() || DEFAULT_MODELO_GEMINI;
    const fallbackRaw =
      options.modeloFallback === undefined
        ? DEFAULT_MODELO_FALLBACK_GEMINI
        : options.modeloFallback.trim();
    this.modeloFallback =
      fallbackRaw && fallbackRaw !== this.modelo ? fallbackRaw : null;
    this.timeoutMs = options.timeoutMs ?? 8000;
  }

  private async invocarModelo<T>(
    modelo: string,
    parts: GeminiPart[],
    systemInstruction: string,
    responseSchema: Schema,
    parser: (rawText: string) => T,
    budgetMs: number,
  ): Promise<T> {
    if (!this.ai) {
      throw new CopilotoIANoDisponibleError(
        'Falta configurar GEMINI_API_KEY en el servidor. Usá la carga rápida manual.',
      );
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), budgetMs);

    try {
      const response = await this.ai.models.generateContent({
        model: modelo,
        contents: [{ role: 'user', parts }],
        config: {
          systemInstruction,
          responseMimeType: 'application/json',
          responseSchema,
          temperature: 0.1,
          abortSignal: controller.signal,
        },
      });

      return parser(response.text ?? '');
    } finally {
      clearTimeout(timer);
    }
  }

  private async invocarConFallback<T>(
    parts: GeminiPart[],
    systemInstruction: string,
    responseSchema: Schema,
    parser: (rawText: string) => T,
  ): Promise<T> {
    if (!this.ai) {
      throw new CopilotoIANoDisponibleError(
        'Falta configurar GEMINI_API_KEY en el servidor. Usá la carga rápida manual.',
      );
    }

    const inicioMs = Date.now();
    const budgetPrimario = this.modeloFallback
      ? Math.min(this.timeoutMs, Math.floor(this.timeoutMs * 0.65))
      : this.timeoutMs;

    try {
      return await this.invocarModelo(
        this.modelo,
        parts,
        systemInstruction,
        responseSchema,
        parser,
        budgetPrimario,
      );
    } catch (error) {
      if (error instanceof CopilotoIANoDisponibleError) {
        throw error;
      }

      console.warn('[AdaptadorGeminiIA]', {
        modelo: this.modelo,
        motivo: describirErrorSeguro(error),
        elapsedMs: Date.now() - inicioMs,
      });

      const restanteMs = this.timeoutMs - (Date.now() - inicioMs);
      if (this.modeloFallback && restanteMs >= 2000) {
        try {
          return await this.invocarModelo(
            this.modeloFallback,
            parts,
            systemInstruction,
            responseSchema,
            parser,
            restanteMs,
          );
        } catch (fallbackError) {
          console.warn('[AdaptadorGeminiIA]', {
            modelo: this.modeloFallback,
            motivo: describirErrorSeguro(fallbackError),
            elapsedMs: Date.now() - inicioMs,
          });
        }
      }

      throw new CopilotoIANoDisponibleError();
    }
  }

  async interpretarTextoOVoz(
    entrada: EntradaTextoVozIA,
  ): Promise<PropuestaCargaIA> {
    const parts: GeminiPart[] = [];

    if (entrada.texto?.trim()) {
      parts.push({ text: entrada.texto.trim() });
    }

    if (entrada.audioBase64?.trim()) {
      parts.push({
        inlineData: {
          data: entrada.audioBase64.trim(),
          mimeType: entrada.audioMimeType?.trim() || 'audio/webm',
        },
      });
      if (!entrada.texto?.trim()) {
        parts.push({
          text: 'Escuchá el audio en español rioplatense y devolvé el borrador de movimiento de caja.',
        });
      }
    }

    return this.invocarConFallback(
      parts,
      SYSTEM_INSTRUCTION_CARGA,
      BORRADOR_RESPONSE_SCHEMA,
      parsearRespuestaCargaGemini,
    );
  }

  async leerComprobante(
    entrada: EntradaImagenComprobanteIA,
  ): Promise<PropuestaCargaIA> {
    const base64Limpio = entrada.imagenBase64
      .replace(/^data:image\/[a-zA-Z0-9.+-]+;base64,/, '')
      .trim();

    const nota = entrada.notaOpcional?.trim();
    const parts: GeminiPart[] = [
      {
        inlineData: {
          data: base64Limpio,
          mimeType: entrada.mimeType.trim(),
        },
      },
      {
        text: nota
          ? `Leé este comprobante o ticket y devolvé el JSON estructurado. Nota del cajero: ${nota}`
          : 'Leé este comprobante o ticket y devolvé el JSON estructurado del movimiento de caja.',
      },
    ];

    return this.invocarConFallback(
      parts,
      SYSTEM_INSTRUCTION_COMPROBANTE,
      COMPROBANTE_RESPONSE_SCHEMA,
      parsearRespuestaComprobanteGemini,
    );
  }

  async asistirOperacion24x7(
    entrada: EntradaAsistenteOperativoIA,
  ): Promise<DiagnosticoGuardia> {
    const ctx = entrada.contextoTurno;
    const resumenSubtotales = ctx.subtotalesPorMetodo
      .map((s) => `${s.codigoMetodo}: $${s.montoEsperado}`)
      .join(' | ');
    const resumenMovs =
      ctx.ultimosMovimientos.length === 0
        ? 'Sin movimientos registrados todavía.'
        : ctx.ultimosMovimientos
            .map(
              (m, idx) =>
                `${idx + 1}. [${m.estadoMovimiento}] ${m.tipoMovimiento} ${m.codigoMetodoPago} $${m.montoOperacion} (${m.origenCarga}) - "${m.conceptoDescripcion ?? 'Sin concepto'}"`,
            )
            .join('\n');

    const prompt = [
      `Comercio: ${ctx.nombreComercio} · Caja #${ctx.numeroCaja} · Operador: ${ctx.operadorNombre}`,
      `Fondo inicial efectivo: $${ctx.fondoInicialEfectivo} · Tolerancia redondeo: $${ctx.multiploRedondeoEfectivo}`,
      `Saldos esperados actuales: ${resumenSubtotales}`,
      `Últimos movimientos del turno (solo lectura):\n${resumenMovs}`,
      `Consulta del operador: "${entrada.consulta.trim()}"`,
    ].join('\n\n');

    return this.invocarConFallback(
      [{ text: prompt }],
      SYSTEM_INSTRUCTION_ASISTENTE_24X7,
      DIAGNOSTICO_RESPONSE_SCHEMA,
      parsearRespuestaDiagnosticoGemini,
    );
  }
}

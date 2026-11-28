import { GoogleGenAI, Type, type Schema } from '@google/genai';
import { z } from 'zod';
import {
  construirPropuestaCargaDeterministica,
  type BorradorMovimiento,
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

  private async invocarModelo(
    modelo: string,
    parts: GeminiPart[],
    budgetMs: number,
  ): Promise<PropuestaCargaIA> {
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
          systemInstruction: SYSTEM_INSTRUCTION_CARGA,
          responseMimeType: 'application/json',
          responseSchema: BORRADOR_RESPONSE_SCHEMA,
          temperature: 0.1,
          abortSignal: controller.signal,
        },
      });

      return parsearRespuestaCargaGemini(response.text ?? '');
    } finally {
      clearTimeout(timer);
    }
  }

  async interpretarTextoOVoz(
    entrada: EntradaTextoVozIA,
  ): Promise<PropuestaCargaIA> {
    if (!this.ai) {
      throw new CopilotoIANoDisponibleError(
        'Falta configurar GEMINI_API_KEY en el servidor. Usá la carga rápida manual.',
      );
    }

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

    const inicioMs = Date.now();
    const budgetPrimario = this.modeloFallback
      ? Math.min(this.timeoutMs, Math.floor(this.timeoutMs * 0.65))
      : this.timeoutMs;

    try {
      return await this.invocarModelo(this.modelo, parts, budgetPrimario);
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
}

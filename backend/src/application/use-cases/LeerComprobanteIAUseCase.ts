import {
  CopilotoIANoDisponibleError,
  EntradaIAInvalidaError,
} from '../../domain/errors/DominioError.js';
import type {
  EntradaImagenComprobanteIA,
  InterpretarMovimientoResultadoDTO,
} from '../dto/CopilotoDTO.js';
import type { CopilotoIA } from '../ports/out/CopilotoIA.js';

const MIMES_IMAGEN_PERMITIDOS = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
]);

/**
 * Caso de uso CU-LeerComprobanteIA (Issue #9 · RF-07, RN-09, R2, R3).
 * Extrae datos de un ticket/comprobante sin impactar el libro contable hasta confirmación humana.
 */
export class LeerComprobanteIAUseCase {
  constructor(private readonly copilotoIA: CopilotoIA) {}

  async ejecutar(
    entrada: EntradaImagenComprobanteIA,
  ): Promise<InterpretarMovimientoResultadoDTO> {
    const imagenLimpia = entrada.imagenBase64
      .replace(/^data:image\/[a-zA-Z0-9.+-]+;base64,/, '')
      .trim();

    if (!imagenLimpia) {
      throw new EntradaIAInvalidaError(
        'Adjuntá una imagen válida de ticket o comprobante.',
      );
    }

    const mimeLimpio = entrada.mimeType.trim().toLowerCase();
    if (!MIMES_IMAGEN_PERMITIDOS.has(mimeLimpio)) {
      throw new EntradaIAInvalidaError(
        'Formato de imagen no soportado. Usá JPG, PNG o WEBP.',
      );
    }

    const propuesta = await this.copilotoIA.leerComprobante({
      imagenBase64: imagenLimpia,
      mimeType: mimeLimpio,
      notaOpcional: entrada.notaOpcional?.trim() || undefined,
    });

    if (!propuesta.esValida()) {
      throw new CopilotoIANoDisponibleError(
        'No se pudo interpretar el comprobante con un formato contable válido. Usá la carga rápida manual.',
      );
    }

    const borradoresDTO = propuesta.borradores.map((b) => b.aDTO());
    const todosConfiables = borradoresDTO.every((b) => b.es_confiable);
    const cantidadProductos = propuesta.itemsDetectados.length;

    let respuestaAsistente: string;
    if (cantidadProductos > 0) {
      respuestaAsistente = todosConfiables
        ? `Leí el comprobante y detecté ${cantidadProductos} ${cantidadProductos === 1 ? 'ítem' : 'ítems'}. Verificá el borrador y confirmá para registrarlo (RN-09):`
        : `Leí el comprobante (${cantidadProductos} ítems), pero te recomiendo verificar los datos antes de confirmar (RN-09):`;
    } else {
      respuestaAsistente = todosConfiables
        ? 'Leí el comprobante y armé este borrador editable (RN-09). Revisá el importe y medio de pago antes de confirmar:'
        : 'Analicé la imagen, pero conviene verificar manualmente algunos campos antes de confirmar (RN-09):';
    }

    return {
      borrador: borradoresDTO[0]!,
      borradores: borradoresDTO,
      items_detectados: propuesta.itemsDetectados,
      total_items_calculado: propuesta.totalItemsCalculado,
      advertencia_conciliacion: propuesta.advertenciaConciliacion,
      es_pago_mixto_dividido: propuesta.esPagoMixtoDividido,
      metadatos_comprobante: propuesta.metadatosComprobante,
      respuesta_asistente: respuestaAsistente,
    };
  }
}

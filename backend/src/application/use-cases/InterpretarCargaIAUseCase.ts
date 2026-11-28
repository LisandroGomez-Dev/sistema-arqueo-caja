import {
  CopilotoIANoDisponibleError,
  EntradaIAInvalidaError,
} from '../../domain/errors/DominioError.js';
import type {
  EntradaTextoVozIA,
  InterpretarMovimientoResultadoDTO,
} from '../dto/CopilotoDTO.js';
import type { CopilotoIA } from '../ports/out/CopilotoIA.js';

/**
 * Caso de uso CU-CargaRapidaIA (Issue #8 · RN-09, R3).
 * Solo genera un borrador editable; jamás impacta la caja sin confirmación del operador.
 */
export class InterpretarCargaIAUseCase {
  constructor(private readonly copilotoIA: CopilotoIA) {}

  async ejecutar(
    entrada: EntradaTextoVozIA,
  ): Promise<InterpretarMovimientoResultadoDTO> {
    const textoLimpio = entrada.texto?.trim();
    const audioLimpio = entrada.audioBase64?.trim();

    if (!textoLimpio && !audioLimpio) {
      throw new EntradaIAInvalidaError(
        'Escribí o dictá el movimiento que querés cargar.',
      );
    }

    const propuesta = await this.copilotoIA.interpretarTextoOVoz({
      texto: textoLimpio,
      audioBase64: audioLimpio,
      audioMimeType: entrada.audioMimeType,
    });

    if (!propuesta.esValida()) {
      throw new CopilotoIANoDisponibleError(
        'La sugerencia recibida no tuvo un formato contable válido. Usá la carga rápida manual.',
      );
    }

    const borradoresDTO = propuesta.borradores.map((b) => b.aDTO());
    const todosConfiables = borradoresDTO.every((b) => b.es_confiable);
    const cantidadProductos = propuesta.itemsDetectados.length;
    const cantidadBorradores = borradoresDTO.length;

    let respuestaAsistente: string;
    if (cantidadProductos > 0 && cantidadBorradores > 1) {
      respuestaAsistente = todosConfiables
        ? `Detecté ${cantidadProductos} productos y calculé ${cantidadBorradores} borradores por medio de pago (RN-02, RN-09). Revisá y confirmá:`
        : `Detecté ${cantidadProductos} productos en ${cantidadBorradores} medios de pago. Te recomiendo revisar los importes antes de confirmar (RN-09):`;
    } else if (cantidadProductos > 0) {
      respuestaAsistente = todosConfiables
        ? `Detecté ${cantidadProductos} ${cantidadProductos === 1 ? 'producto' : 'productos'} y calculé el total exacto. Verificá el listado y confirmá el borrador (RN-09):`
        : `Detecté ${cantidadProductos} ${cantidadProductos === 1 ? 'producto' : 'productos'}, pero conviene revisar algunos campos antes de confirmar (RN-09):`;
    } else if (cantidadBorradores > 1) {
      respuestaAsistente = todosConfiables
        ? `Armé ${cantidadBorradores} borradores separados por medio de pago (RN-02, RN-09). Revisalos y confirmá:`
        : `Armé ${cantidadBorradores} borradores por medio de pago; te recomiendo revisar los importes antes de confirmar (RN-09):`;
    } else {
      respuestaAsistente = todosConfiables
        ? 'Armé este borrador editable (RN-09). Revisá los datos y confirmá para impactar en el Libro Diario:'
        : 'Armé este borrador, pero te recomiendo revisar algunos campos antes de confirmar (RN-09):';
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

import type {
  DiagnosticoGuardia,
  EntradaAsistenteOperativoIA,
  EntradaImagenComprobanteIA,
  EntradaTextoVozIA,
  PropuestaCargaIA,
} from '../../dto/CopilotoDTO.js';

/**
 * Puerto de salida para el Copiloto IA (Patrón GoF Adapter · RN-09, R3).
 */
export interface CopilotoIA {
  interpretarTextoOVoz(entrada: EntradaTextoVozIA): Promise<PropuestaCargaIA>;
  leerComprobante(entrada: EntradaImagenComprobanteIA): Promise<PropuestaCargaIA>;
  asistirOperacion24x7(
    entrada: EntradaAsistenteOperativoIA,
  ): Promise<DiagnosticoGuardia>;
}

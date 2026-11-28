import type { RolUsuario } from '../../domain/entities/Usuario.js';
import {
  IncidenciaNoEncontradaError,
  RolNoAutorizadoError,
} from '../../domain/errors/DominioError.js';
import type { IncidenciaDTO } from '../dto/IncidenciaDTO.js';
import type { IncidenciaRepositoryPort } from '../ports/out/IncidenciaRepositoryPort.js';

export interface ResolverIncidenciaInput {
  idIncidencia: string;
  idUsuarioEncargado: string;
  rolUsuario: RolUsuario;
}

/**
 * Marca una incidencia de turno como RESUELTA registrando usuario y timestamp (RN-08, RN-10).
 */
export class ResolverIncidenciaUseCase {
  constructor(private readonly incidenciaRepo: IncidenciaRepositoryPort) {}

  async ejecutar(input: ResolverIncidenciaInput): Promise<IncidenciaDTO> {
    if (input.rolUsuario !== 'ENCARGADO') {
      throw new RolNoAutorizadoError(
        'Solo un usuario con rol ENCARGADO puede resolver partes de incidencia (RN-08).',
      );
    }

    const incidencia = await this.incidenciaRepo.buscarPorId(
      input.idIncidencia,
    );
    if (!incidencia) {
      throw new IncidenciaNoEncontradaError();
    }

    incidencia.resolver(input.idUsuarioEncargado);

    return this.incidenciaRepo.marcarResuelta(incidencia);
  }
}

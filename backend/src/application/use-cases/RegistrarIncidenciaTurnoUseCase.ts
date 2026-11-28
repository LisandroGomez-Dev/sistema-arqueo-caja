import { randomUUID } from 'node:crypto';
import {
  IncidenciaTurno,
  type CategoriaIncidencia,
} from '../../domain/entities/IncidenciaTurno.js';
import {
  RolNoAutorizadoError,
  TurnoCerradoError,
  TurnoNoEncontradoError,
} from '../../domain/errors/DominioError.js';
import type { RolUsuario } from '../../domain/entities/Usuario.js';
import type { IncidenciaDTO } from '../dto/IncidenciaDTO.js';
import type { IncidenciaRepositoryPort } from '../ports/out/IncidenciaRepositoryPort.js';
import type { TurnoRepositoryPort } from '../ports/out/TurnoRepositoryPort.js';

export interface RegistrarIncidenciaTurnoInput {
  idTurno: string;
  idUsuario: string;
  rolUsuario: RolUsuario;
  categoriaIncidencia: CategoriaIncidencia;
  detalleIncidencia: string;
}

/**
 * Persiste un parte de incidencia vinculado al turno activo tras confirmación del operador (RN-10).
 */
export class RegistrarIncidenciaTurnoUseCase {
  constructor(
    private readonly turnoRepo: TurnoRepositoryPort,
    private readonly incidenciaRepo: IncidenciaRepositoryPort,
  ) {}

  async ejecutar(input: RegistrarIncidenciaTurnoInput): Promise<IncidenciaDTO> {
    const turno = await this.turnoRepo.buscarPorId(input.idTurno);
    if (!turno) {
      throw new TurnoNoEncontradoError();
    }

    if (
      input.rolUsuario !== 'ENCARGADO' &&
      turno.idUsuarioApertura !== input.idUsuario
    ) {
      throw new RolNoAutorizadoError(
        'Solo podés registrar partes de incidencia sobre tu propio turno (RN-08).',
      );
    }

    if (turno.obtenerCodigoEstado() !== 'ABIERTO') {
      throw new TurnoCerradoError(
        'No se pueden registrar incidencias sobre un turno ya cerrado (RN-05).',
      );
    }

    const incidencia = IncidenciaTurno.crearNueva({
      idIncidencia: randomUUID(),
      idTurno: turno.idTurno,
      idUsuarioReporte: input.idUsuario,
      categoriaIncidencia: input.categoriaIncidencia,
      detalleIncidencia: input.detalleIncidencia,
    });

    return this.incidenciaRepo.guardarNueva(incidencia);
  }
}

import type {
  CategoriaIncidencia,
  EstadoIncidencia,
} from '../../domain/entities/IncidenciaTurno.js';
import type { RolUsuario } from '../../domain/entities/Usuario.js';
import { RolNoAutorizadoError } from '../../domain/errors/DominioError.js';
import type { ListarIncidenciasResultadoDTO } from '../dto/IncidenciaDTO.js';
import type { IncidenciaRepositoryPort } from '../ports/out/IncidenciaRepositoryPort.js';

export interface ListarIncidenciasInput {
  rolUsuario: RolUsuario;
  idTurno?: string;
  estadoIncidencia?: EstadoIncidencia;
  categoriaIncidencia?: CategoriaIncidencia;
}

/**
 * Consulta auditable de partes de incidencia para el Panel Encargado (RF-05, RN-08, RN-10).
 */
export class ListarIncidenciasUseCase {
  constructor(private readonly incidenciaRepo: IncidenciaRepositoryPort) {}

  async ejecutar(
    input: ListarIncidenciasInput,
  ): Promise<ListarIncidenciasResultadoDTO> {
    if (input.rolUsuario !== 'ENCARGADO') {
      throw new RolNoAutorizadoError(
        'Solo el Encargado puede consultar el listado completo de incidencias (RN-08).',
      );
    }

    const incidencias = await this.incidenciaRepo.listar({
      idTurno: input.idTurno,
      estadoIncidencia: input.estadoIncidencia,
      categoriaIncidencia: input.categoriaIncidencia,
    });

    const pendientes = incidencias.filter(
      (i) => i.estado_incidencia === 'PENDIENTE',
    ).length;

    return {
      incidencias,
      resumen: {
        total: incidencias.length,
        pendientes,
        resueltas: incidencias.length - pendientes,
      },
    };
  }
}

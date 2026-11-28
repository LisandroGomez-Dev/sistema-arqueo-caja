import type {
  CategoriaIncidencia,
  EstadoIncidencia,
  IncidenciaTurno,
} from '../../../domain/entities/IncidenciaTurno.js';
import type { IncidenciaDTO } from '../../dto/IncidenciaDTO.js';

export interface FiltroListarIncidencias {
  idTurno?: string;
  estadoIncidencia?: EstadoIncidencia;
  categoriaIncidencia?: CategoriaIncidencia;
}

export interface IncidenciaRepositoryPort {
  guardarNueva(incidencia: IncidenciaTurno): Promise<IncidenciaDTO>;
  buscarPorId(idIncidencia: string): Promise<IncidenciaTurno | null>;
  marcarResuelta(incidencia: IncidenciaTurno): Promise<IncidenciaDTO>;
  listar(filtro: FiltroListarIncidencias): Promise<IncidenciaDTO[]>;
}

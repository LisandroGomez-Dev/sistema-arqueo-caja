import type {
  CategoriaIncidencia,
  EstadoIncidencia,
} from '../../domain/entities/IncidenciaTurno.js';
import type { RolUsuario } from '../../domain/entities/Usuario.js';

export interface IncidenciaDTO {
  id_incidencia: string;
  id_turno: string;
  caja: {
    id_caja: string;
    numero_caja: number;
    nombre_caja: string;
  };
  categoria_incidencia: CategoriaIncidencia;
  detalle_incidencia: string;
  estado_incidencia: EstadoIncidencia;
  fecha_hora_reporte: string;
  fecha_hora_resolucion: string | null;
  usuario_reporte: {
    id_usuario: string;
    nombre_completo: string;
    rol_usuario: RolUsuario;
  };
  usuario_resolucion: {
    id_usuario: string;
    nombre_completo: string;
    rol_usuario: RolUsuario;
  } | null;
}

export interface ListarIncidenciasResultadoDTO {
  incidencias: IncidenciaDTO[];
  resumen: {
    total: number;
    pendientes: number;
    resueltas: number;
  };
}

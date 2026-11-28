import {
  DetalleIncidenciaObligatorioError,
  IncidenciaYaResueltaError,
} from '../errors/DominioError.js';

export type CategoriaIncidencia =
  | 'POSNET'
  | 'QR_PENDIENTE'
  | 'DESCUADRE'
  | 'SISTEMA'
  | 'OTRO';

export type EstadoIncidencia = 'PENDIENTE' | 'RESUELTA';

export interface IncidenciaTurnoProps {
  idIncidencia: string;
  idTurno: string;
  idUsuarioReporte: string;
  categoriaIncidencia: CategoriaIncidencia;
  detalleIncidencia: string;
  estadoIncidencia: EstadoIncidencia;
  idUsuarioResolucion?: string | null;
  fechaHoraResolucion?: Date | null;
  fechaHoraReporte?: Date;
}

/**
 * Entidad de dominio para partes de contingencia vinculados a un turno (RN-10).
 * Cero dependencias externas.
 */
export class IncidenciaTurno {
  readonly idIncidencia: string;
  readonly idTurno: string;
  readonly idUsuarioReporte: string;
  readonly categoriaIncidencia: CategoriaIncidencia;
  readonly detalleIncidencia: string;
  private estadoIncidencia: EstadoIncidencia;
  private idUsuarioResolucion: string | null;
  private fechaHoraResolucion: Date | null;
  readonly fechaHoraReporte: Date;

  constructor(props: IncidenciaTurnoProps) {
    this.idIncidencia = props.idIncidencia;
    this.idTurno = props.idTurno;
    this.idUsuarioReporte = props.idUsuarioReporte;
    this.categoriaIncidencia = props.categoriaIncidencia;
    this.detalleIncidencia = props.detalleIncidencia.trim();
    this.estadoIncidencia = props.estadoIncidencia;
    this.idUsuarioResolucion = props.idUsuarioResolucion ?? null;
    this.fechaHoraResolucion = props.fechaHoraResolucion ?? null;
    this.fechaHoraReporte = props.fechaHoraReporte ?? new Date();
  }

  static crearNueva(params: {
    idIncidencia: string;
    idTurno: string;
    idUsuarioReporte: string;
    categoriaIncidencia: CategoriaIncidencia;
    detalleIncidencia: string;
    fechaHoraReporte?: Date;
  }): IncidenciaTurno {
    const detalleLimpio = params.detalleIncidencia.trim();
    if (detalleLimpio.length < 5) {
      throw new DetalleIncidenciaObligatorioError();
    }

    return new IncidenciaTurno({
      idIncidencia: params.idIncidencia,
      idTurno: params.idTurno,
      idUsuarioReporte: params.idUsuarioReporte,
      categoriaIncidencia: params.categoriaIncidencia,
      detalleIncidencia: detalleLimpio,
      estadoIncidencia: 'PENDIENTE',
      idUsuarioResolucion: null,
      fechaHoraResolucion: null,
      fechaHoraReporte: params.fechaHoraReporte ?? new Date(),
    });
  }

  getEstado(): EstadoIncidencia {
    return this.estadoIncidencia;
  }

  getIdUsuarioResolucion(): string | null {
    return this.idUsuarioResolucion;
  }

  getFechaHoraResolucion(): Date | null {
    return this.fechaHoraResolucion;
  }

  resolver(idUsuarioResolucion: string, fechaHoraResolucion = new Date()): void {
    if (this.estadoIncidencia === 'RESUELTA') {
      throw new IncidenciaYaResueltaError();
    }

    this.estadoIncidencia = 'RESUELTA';
    this.idUsuarioResolucion = idUsuarioResolucion;
    this.fechaHoraResolucion = fechaHoraResolucion;
  }
}

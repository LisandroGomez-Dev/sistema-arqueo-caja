import type { PrismaClient } from '@prisma/client';
import type { IncidenciaDTO } from '../../application/dto/IncidenciaDTO.js';
import type {
  FiltroListarIncidencias,
  IncidenciaRepositoryPort,
} from '../../application/ports/out/IncidenciaRepositoryPort.js';
import {
  IncidenciaTurno,
  type CategoriaIncidencia,
  type EstadoIncidencia,
} from '../../domain/entities/IncidenciaTurno.js';
import type { CatalogoCache, CatalogoSnapshot } from './CatalogoCache.js';

interface IncidenciaRowConTurno {
  id_incidencia: string;
  id_turno: string;
  id_usuario_reporte: string;
  categoria_incidencia: CategoriaIncidencia;
  detalle_incidencia: string;
  estado_incidencia: EstadoIncidencia;
  id_usuario_resolucion: string | null;
  fecha_hora_resolucion: Date | null;
  fecha_hora_reporte: Date;
  turno: {
    id_caja: string;
  };
}

export class PrismaIncidenciaRepository implements IncidenciaRepositoryPort {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly catalogo: CatalogoCache,
  ) {}

  private mapearEntidad(row: {
    id_incidencia: string;
    id_turno: string;
    id_usuario_reporte: string;
    categoria_incidencia: CategoriaIncidencia;
    detalle_incidencia: string;
    estado_incidencia: EstadoIncidencia;
    id_usuario_resolucion: string | null;
    fecha_hora_resolucion: Date | null;
    fecha_hora_reporte: Date;
  }): IncidenciaTurno {
    return new IncidenciaTurno({
      idIncidencia: row.id_incidencia,
      idTurno: row.id_turno,
      idUsuarioReporte: row.id_usuario_reporte,
      categoriaIncidencia: row.categoria_incidencia,
      detalleIncidencia: row.detalle_incidencia,
      estadoIncidencia: row.estado_incidencia,
      idUsuarioResolucion: row.id_usuario_resolucion,
      fechaHoraResolucion: row.fecha_hora_resolucion,
      fechaHoraReporte: row.fecha_hora_reporte,
    });
  }

  private mapearDTO(
    row: IncidenciaRowConTurno,
    snap: CatalogoSnapshot,
  ): IncidenciaDTO {
    const caja = snap.cajasResumenPorId.get(row.turno.id_caja) ?? {
      id_caja: row.turno.id_caja,
      numero_caja: 0,
      nombre_caja: 'Caja',
    };
    const usuarioRep = snap.usuariosPorId.get(row.id_usuario_reporte);
    const usuarioRes = row.id_usuario_resolucion
      ? snap.usuariosPorId.get(row.id_usuario_resolucion)
      : undefined;

    return {
      id_incidencia: row.id_incidencia,
      id_turno: row.id_turno,
      caja,
      categoria_incidencia: row.categoria_incidencia,
      detalle_incidencia: row.detalle_incidencia,
      estado_incidencia: row.estado_incidencia,
      fecha_hora_reporte: row.fecha_hora_reporte.toISOString(),
      fecha_hora_resolucion: row.fecha_hora_resolucion
        ? row.fecha_hora_resolucion.toISOString()
        : null,
      usuario_reporte: {
        id_usuario: row.id_usuario_reporte,
        nombre_completo: usuarioRep?.nombreCompleto ?? 'Operador',
        rol_usuario: usuarioRep?.rolUsuario ?? 'CAJERO',
      },
      usuario_resolucion: usuarioRes
        ? {
            id_usuario: usuarioRes.idUsuario,
            nombre_completo: usuarioRes.nombreCompleto,
            rol_usuario: usuarioRes.rolUsuario,
          }
        : null,
    };
  }

  async guardarNueva(incidencia: IncidenciaTurno): Promise<IncidenciaDTO> {
    const [row, snap] = await Promise.all([
      this.prisma.incidenciaTurno.create({
        data: {
          id_incidencia: incidencia.idIncidencia,
          id_turno: incidencia.idTurno,
          id_usuario_reporte: incidencia.idUsuarioReporte,
          categoria_incidencia: incidencia.categoriaIncidencia,
          detalle_incidencia: incidencia.detalleIncidencia,
          estado_incidencia: incidencia.getEstado(),
          fecha_hora_reporte: incidencia.fechaHoraReporte,
        },
        include: {
          turno: { select: { id_caja: true } },
        },
      }),
      this.catalogo.obtener(),
    ]);

    return this.mapearDTO(row, snap);
  }

  async buscarPorId(idIncidencia: string): Promise<IncidenciaTurno | null> {
    const row = await this.prisma.incidenciaTurno.findUnique({
      where: { id_incidencia: idIncidencia },
    });
    return row ? this.mapearEntidad(row) : null;
  }

  async marcarResuelta(incidencia: IncidenciaTurno): Promise<IncidenciaDTO> {
    const [row, snap] = await Promise.all([
      this.prisma.incidenciaTurno.update({
        where: { id_incidencia: incidencia.idIncidencia },
        data: {
          estado_incidencia: incidencia.getEstado(),
          id_usuario_resolucion: incidencia.getIdUsuarioResolucion(),
          fecha_hora_resolucion: incidencia.getFechaHoraResolucion(),
        },
        include: {
          turno: { select: { id_caja: true } },
        },
      }),
      this.catalogo.obtener(),
    ]);

    return this.mapearDTO(row, snap);
  }

  async listar(filtro: FiltroListarIncidencias): Promise<IncidenciaDTO[]> {
    const where: {
      id_turno?: string;
      estado_incidencia?: EstadoIncidencia;
      categoria_incidencia?: CategoriaIncidencia;
    } = {};

    if (filtro.idTurno) where.id_turno = filtro.idTurno;
    if (filtro.estadoIncidencia) {
      where.estado_incidencia = filtro.estadoIncidencia;
    }
    if (filtro.categoriaIncidencia) {
      where.categoria_incidencia = filtro.categoriaIncidencia;
    }

    const [rows, snap] = await Promise.all([
      this.prisma.incidenciaTurno.findMany({
        where,
        orderBy: [
          { estado_incidencia: 'asc' },
          { fecha_hora_reporte: 'desc' },
        ],
        include: {
          turno: { select: { id_caja: true } },
        },
      }),
      this.catalogo.obtener(),
    ]);

    return rows.map((r) => this.mapearDTO(r, snap));
  }
}

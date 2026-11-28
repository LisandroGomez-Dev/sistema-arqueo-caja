import {
  CopilotoIANoDisponibleError,
  EntradaIAInvalidaError,
  RolNoAutorizadoError,
  TurnoNoEncontradoError,
} from '../../domain/errors/DominioError.js';
import type { RolUsuario } from '../../domain/entities/Usuario.js';
import type { DiagnosticoGuardiaDTO } from '../dto/CopilotoDTO.js';
import type { CopilotoIA } from '../ports/out/CopilotoIA.js';
import type { MovimientoRepositoryPort } from '../ports/out/MovimientoRepositoryPort.js';
import type { TurnoRepositoryPort } from '../ports/out/TurnoRepositoryPort.js';

export interface AsistirOperativoInput {
  idTurno: string;
  idUsuario: string;
  rolUsuario: RolUsuario;
  consulta: string;
}

/**
 * Caso de uso CU-AsistenteOperativoIA (Issue #10 · RF-08, RN-09, RN-10, R3).
 * Disponible para todos los turnos 24/7 en modo solo lectura; sugiere guía operativa,
 * posibles causas de descuadre y un borrador editable de Parte de Incidencia.
 */
export class AsistirOperativoIAUseCase {
  constructor(
    private readonly turnoRepo: TurnoRepositoryPort,
    private readonly movimientoRepo: MovimientoRepositoryPort,
    private readonly copilotoIA: CopilotoIA,
  ) {}

  async ejecutar(input: AsistirOperativoInput): Promise<DiagnosticoGuardiaDTO> {
    const consultaLimpia = input.consulta.trim();
    if (consultaLimpia.length < 3) {
      throw new EntradaIAInvalidaError(
        'Describí tu consulta operativa o inconveniente en al menos 3 caracteres.',
      );
    }

    const turno = await this.turnoRepo.buscarPorId(input.idTurno);
    if (!turno) {
      throw new TurnoNoEncontradoError();
    }

    if (
      input.rolUsuario !== 'ENCARGADO' &&
      turno.idUsuarioApertura !== input.idUsuario
    ) {
      throw new RolNoAutorizadoError(
        'Solo podés consultar el asistente operativo sobre tu propio turno (RN-08).',
      );
    }

    const [resumenTurno, movimientos] = await Promise.all([
      this.turnoRepo.obtenerResumenTurnoActivo(turno),
      this.movimientoRepo.listarPorTurno(turno.idTurno),
    ]);

    const ultimosMovimientos = movimientos.slice(0, 25).map((m) => ({
      tipoMovimiento: m.tipo_movimiento,
      codigoMetodoPago: m.metodo_pago.codigo_metodo,
      montoOperacion: m.monto_operacion,
      conceptoDescripcion: m.concepto_descripcion,
      origenCarga: m.origen_carga,
      estadoMovimiento: m.estado_movimiento,
      fechaHoraRegistro: m.fecha_hora_registro,
    }));

    const diagnostico = await this.copilotoIA.asistirOperacion24x7({
      consulta: consultaLimpia,
      contextoTurno: {
        numeroCaja: resumenTurno.caja.numero_caja,
        nombreComercio: resumenTurno.configuracion.nombre_comercio,
        operadorNombre: resumenTurno.usuario_apertura.nombre_completo,
        fondoInicialEfectivo: resumenTurno.fondo_inicial_efectivo,
        multiploRedondeoEfectivo:
          resumenTurno.configuracion.multiplo_redondeo_efectivo,
        subtotalesPorMetodo: resumenTurno.subtotales_por_metodo.map((s) => ({
          codigoMetodo: s.codigo_metodo,
          montoEsperado: s.monto_esperado,
        })),
        ultimosMovimientos,
      },
    });

    if (!diagnostico.esValido()) {
      throw new CopilotoIANoDisponibleError(
        'El asistente operativo no pudo generar una respuesta válida. Podés cargar el parte de incidencia manualmente.',
      );
    }

    return diagnostico.aDTO();
  }
}

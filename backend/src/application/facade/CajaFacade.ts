import type { RolUsuario } from '../../domain/entities/Usuario.js';
import {
  ArqueoNoEncontradoError,
  CajaOcupadaError,
  ConfiguracionNoEncontradaError,
  RolNoAutorizadoError,
  TurnoYaAbiertoError,
} from '../../domain/errors/DominioError.js';
import type {
  ArqueoCierreDTO,
  HistorialArqueosResultadoDTO,
} from '../dto/ArqueoDTO.js';
import type {
  DiagnosticoGuardiaDTO,
  EntradaImagenComprobanteIA,
  EntradaTextoVozIA,
  InterpretarMovimientoResultadoDTO,
} from '../dto/CopilotoDTO.js';
import type {
  IncidenciaDTO,
  ListarIncidenciasResultadoDTO,
} from '../dto/IncidenciaDTO.js';
import {
  mapearConfiguracionCajaDTO,
  type ConfiguracionCajaDTO,
} from '../dto/ConfiguracionDTO.js';
import type {
  AnularMovimientoResultadoDTO,
  MovimientoDTO,
  RegistrarMovimientoResultadoDTO,
} from '../dto/MovimientoDTO.js';
import type {
  CajaConEstadoDTO,
  ConfiguracionPublicaDTO,
  OperadorPublicoDTO,
  TurnoActivoDTO,
} from '../dto/TurnoActivoDTO.js';
import type { ArqueoRepositoryPort } from '../ports/out/ArqueoRepositoryPort.js';
import type { CajaRepositoryPort } from '../ports/out/CajaRepositoryPort.js';
import type { ConfiguracionRepositoryPort } from '../ports/out/ConfiguracionRepositoryPort.js';
import type { CopilotoIA } from '../ports/out/CopilotoIA.js';
import type { IncidenciaRepositoryPort } from '../ports/out/IncidenciaRepositoryPort.js';
import type { MetodoPagoRepositoryPort } from '../ports/out/MetodoPagoRepositoryPort.js';
import type { MovimientoRepositoryPort } from '../ports/out/MovimientoRepositoryPort.js';
import type { PinHasherPort } from '../ports/out/PinHasherPort.js';
import type { TurnoRepositoryPort } from '../ports/out/TurnoRepositoryPort.js';
import type { UsuarioRepositoryPort } from '../ports/out/UsuarioRepositoryPort.js';
import { AbrirTurnoUseCase } from '../use-cases/AbrirTurnoUseCase.js';
import {
  AnularMovimientoUseCase,
  type AnularMovimientoInput,
} from '../use-cases/AnularMovimientoUseCase.js';
import { AutenticarUsuarioUseCase } from '../use-cases/AutenticarUsuarioUseCase.js';
import {
  CerrarTurnoUseCase,
  type CerrarTurnoInput,
} from '../use-cases/CerrarTurnoUseCase.js';
import {
  ConsultarHistorialArqueosUseCase,
  type ConsultarHistorialArqueosInput,
} from '../use-cases/ConsultarHistorialArqueosUseCase.js';
import {
  ConfigurarRedondeoUseCase,
  type ConfigurarRedondeoInput,
} from '../use-cases/ConfigurarRedondeoUseCase.js';
import {
  AsistirOperativoIAUseCase,
  type AsistirOperativoInput,
} from '../use-cases/AsistirOperativoIAUseCase.js';
import { InterpretarCargaIAUseCase } from '../use-cases/InterpretarCargaIAUseCase.js';
import { LeerComprobanteIAUseCase } from '../use-cases/LeerComprobanteIAUseCase.js';
import {
  ListarIncidenciasUseCase,
  type ListarIncidenciasInput,
} from '../use-cases/ListarIncidenciasUseCase.js';
import { ListarMovimientosTurnoUseCase } from '../use-cases/ListarMovimientosTurnoUseCase.js';
import { ObtenerTurnoActivoUseCase } from '../use-cases/ObtenerTurnoActivoUseCase.js';
import { ObtenerTurnoPorIdUseCase } from '../use-cases/ObtenerTurnoPorIdUseCase.js';
import {
  RegistrarIncidenciaTurnoUseCase,
  type RegistrarIncidenciaTurnoInput,
} from '../use-cases/RegistrarIncidenciaTurnoUseCase.js';
import {
  RegistrarMovimientoUseCase,
  type RegistrarMovimientoInput,
} from '../use-cases/RegistrarMovimientoUseCase.js';
import {
  ResolverIncidenciaUseCase,
  type ResolverIncidenciaInput,
} from '../use-cases/ResolverIncidenciaUseCase.js';

export interface CajaFacadeDependencies {
  turnoRepo: TurnoRepositoryPort;
  usuarioRepo: UsuarioRepositoryPort;
  cajaRepo: CajaRepositoryPort;
  configRepo: ConfiguracionRepositoryPort;
  metodoPagoRepo: MetodoPagoRepositoryPort;
  movimientoRepo: MovimientoRepositoryPort;
  arqueoRepo: ArqueoRepositoryPort;
  incidenciaRepo: IncidenciaRepositoryPort;
  copilotoIA: CopilotoIA;
  pinHasher: PinHasherPort;
}

/**
 * Patrón Facade (GoF): punto de entrada único para operaciones multi-caja.
 */
export class CajaFacade {
  private readonly turnoRepo: TurnoRepositoryPort;
  private readonly usuarioRepo: UsuarioRepositoryPort;
  private readonly cajaRepo: CajaRepositoryPort;
  private readonly configRepo: ConfiguracionRepositoryPort;
  private readonly arqueoRepo: ArqueoRepositoryPort;
  private readonly autenticarUsuarioUC: AutenticarUsuarioUseCase;
  private readonly abrirTurnoUC: AbrirTurnoUseCase;
  private readonly obtenerTurnoActivoUC: ObtenerTurnoActivoUseCase;
  private readonly obtenerTurnoPorIdUC: ObtenerTurnoPorIdUseCase;
  private readonly registrarMovimientoUC: RegistrarMovimientoUseCase;
  private readonly listarMovimientosTurnoUC: ListarMovimientosTurnoUseCase;
  private readonly anularMovimientoUC: AnularMovimientoUseCase;
  private readonly configurarRedondeoUC: ConfigurarRedondeoUseCase;
  private readonly cerrarTurnoUC: CerrarTurnoUseCase;
  private readonly consultarHistorialArqueosUC: ConsultarHistorialArqueosUseCase;
  private readonly interpretarCargaIAUC: InterpretarCargaIAUseCase;
  private readonly leerComprobanteIAUC: LeerComprobanteIAUseCase;
  private readonly asistirOperativoIAUC: AsistirOperativoIAUseCase;
  private readonly registrarIncidenciaTurnoUC: RegistrarIncidenciaTurnoUseCase;
  private readonly listarIncidenciasUC: ListarIncidenciasUseCase;
  private readonly resolverIncidenciaUC: ResolverIncidenciaUseCase;

  constructor(deps: CajaFacadeDependencies) {
    this.turnoRepo = deps.turnoRepo;
    this.usuarioRepo = deps.usuarioRepo;
    this.cajaRepo = deps.cajaRepo;
    this.configRepo = deps.configRepo;
    this.arqueoRepo = deps.arqueoRepo;
    this.autenticarUsuarioUC = new AutenticarUsuarioUseCase(deps.usuarioRepo, deps.pinHasher);
    this.abrirTurnoUC = new AbrirTurnoUseCase(deps.turnoRepo, deps.usuarioRepo, deps.cajaRepo);
    this.obtenerTurnoActivoUC = new ObtenerTurnoActivoUseCase(deps.turnoRepo);
    this.obtenerTurnoPorIdUC = new ObtenerTurnoPorIdUseCase(deps.turnoRepo);
    this.registrarMovimientoUC = new RegistrarMovimientoUseCase(
      deps.turnoRepo,
      deps.metodoPagoRepo,
      deps.movimientoRepo,
    );
    this.listarMovimientosTurnoUC = new ListarMovimientosTurnoUseCase(
      deps.turnoRepo,
      deps.movimientoRepo,
    );
    this.anularMovimientoUC = new AnularMovimientoUseCase(
      deps.turnoRepo,
      deps.usuarioRepo,
      deps.movimientoRepo,
      deps.metodoPagoRepo,
    );
    this.configurarRedondeoUC = new ConfigurarRedondeoUseCase(
      deps.configRepo,
      deps.usuarioRepo,
    );
    this.cerrarTurnoUC = new CerrarTurnoUseCase(
      deps.turnoRepo,
      deps.usuarioRepo,
      deps.configRepo,
      deps.metodoPagoRepo,
      deps.arqueoRepo,
    );
    this.consultarHistorialArqueosUC = new ConsultarHistorialArqueosUseCase(
      deps.arqueoRepo,
    );
    this.interpretarCargaIAUC = new InterpretarCargaIAUseCase(deps.copilotoIA);
    this.leerComprobanteIAUC = new LeerComprobanteIAUseCase(deps.copilotoIA);
    this.asistirOperativoIAUC = new AsistirOperativoIAUseCase(
      deps.turnoRepo,
      deps.movimientoRepo,
      deps.copilotoIA,
    );
    this.registrarIncidenciaTurnoUC = new RegistrarIncidenciaTurnoUseCase(
      deps.turnoRepo,
      deps.incidenciaRepo,
    );
    this.listarIncidenciasUC = new ListarIncidenciasUseCase(
      deps.incidenciaRepo,
    );
    this.resolverIncidenciaUC = new ResolverIncidenciaUseCase(
      deps.incidenciaRepo,
    );
  }

  async listarOperadoresActivos(): Promise<OperadorPublicoDTO[]> {
    return this.usuarioRepo.listarActivos();
  }

  async listarCajasConEstado(): Promise<CajaConEstadoDTO[]> {
    return this.cajaRepo.listarActivasConEstado();
  }

  async obtenerConfiguracionPublica(): Promise<ConfiguracionPublicaDTO> {
    const config = await this.configRepo.obtenerActual();
    if (!config) {
      return {
        nombre_comercio: 'Comercio ArqueoCaja',
        multiplo_redondeo_efectivo: '0.00',
      };
    }
    return {
      nombre_comercio: config.nombreComercio,
      multiplo_redondeo_efectivo: config.getMultiploRedondeoEfectivo().aString(),
    };
  }

  async obtenerConfiguracionCaja(): Promise<ConfiguracionCajaDTO> {
    const config = await this.configRepo.obtenerActual();
    if (!config) {
      throw new ConfiguracionNoEncontradaError();
    }
    const usuarioActualizacion = await this.usuarioRepo.buscarPorId(
      config.idUsuarioActualizacion,
    );
    return mapearConfiguracionCajaDTO(config, usuarioActualizacion);
  }

  async configurarRedondeo(
    input: ConfigurarRedondeoInput,
  ): Promise<ConfiguracionCajaDTO> {
    return this.configurarRedondeoUC.ejecutar(input);
  }

  async autenticarUsuario(idUsuario: string, pin: string): Promise<OperadorPublicoDTO> {
    return this.autenticarUsuarioUC.ejecutar(idUsuario, pin);
  }

  async validarSinTurnoAbierto(idUsuario: string, idCaja: string): Promise<void> {
    const [delUsuario, deLaCaja] = await Promise.all([
      this.turnoRepo.buscarTurnoAbiertoPorUsuario(idUsuario),
      this.turnoRepo.buscarTurnoAbiertoPorCaja(idCaja),
    ]);
    if (delUsuario) {
      throw new TurnoYaAbiertoError();
    }
    if (deLaCaja) {
      throw new CajaOcupadaError();
    }
  }

  async obtenerTurnoActivo(idUsuario: string): Promise<TurnoActivoDTO | null> {
    return this.obtenerTurnoActivoUC.ejecutar(idUsuario);
  }

  async listarTurnosActivos(): Promise<TurnoActivoDTO[]> {
    return this.turnoRepo.listarTurnosAbiertos();
  }

  async obtenerTurnoPorId(
    idTurno: string,
    solicitante: { idUsuario: string; rolUsuario: RolUsuario },
  ): Promise<TurnoActivoDTO> {
    return this.obtenerTurnoPorIdUC.ejecutar(idTurno, solicitante);
  }

  async abrirTurno(
    idUsuario: string,
    idCaja: string,
    fondoInicialEfectivo: string,
  ): Promise<TurnoActivoDTO> {
    return this.abrirTurnoUC.ejecutar({
      idUsuario,
      idCaja,
      fondoInicialEfectivo,
    });
  }

  async registrarMovimiento(
    input: RegistrarMovimientoInput,
  ): Promise<RegistrarMovimientoResultadoDTO> {
    return this.registrarMovimientoUC.ejecutar(input);
  }

  async listarMovimientosTurno(
    idTurno: string,
    solicitante: { idUsuario: string; rolUsuario: RolUsuario },
  ): Promise<MovimientoDTO[]> {
    return this.listarMovimientosTurnoUC.ejecutar(idTurno, solicitante);
  }

  async anularMovimiento(
    input: AnularMovimientoInput,
  ): Promise<AnularMovimientoResultadoDTO> {
    return this.anularMovimientoUC.ejecutar(input);
  }

  async cerrarTurno(input: CerrarTurnoInput): Promise<ArqueoCierreDTO> {
    return this.cerrarTurnoUC.ejecutar(input);
  }

  async obtenerArqueoPorId(
    idArqueo: string,
    solicitante: { idUsuario: string; rolUsuario: RolUsuario },
  ): Promise<ArqueoCierreDTO> {
    const arqueo = await this.arqueoRepo.buscarPorId(idArqueo);
    if (!arqueo) {
      throw new ArqueoNoEncontradoError();
    }

    if (
      solicitante.rolUsuario !== 'ENCARGADO' &&
      arqueo.usuario_apertura.id_usuario !== solicitante.idUsuario &&
      arqueo.usuario_cierre.id_usuario !== solicitante.idUsuario
    ) {
      throw new RolNoAutorizadoError(
        'Solo podés consultar los comprobantes de cierre de tus propios turnos (RN-08).',
      );
    }

    return arqueo;
  }

  async consultarHistorialArqueos(
    input: ConsultarHistorialArqueosInput,
  ): Promise<HistorialArqueosResultadoDTO> {
    return this.consultarHistorialArqueosUC.ejecutar(input);
  }

  async solicitarBorradorIA(
    entrada: EntradaTextoVozIA,
  ): Promise<InterpretarMovimientoResultadoDTO> {
    return this.interpretarCargaIAUC.ejecutar(entrada);
  }

  async leerComprobanteIA(
    entrada: EntradaImagenComprobanteIA,
  ): Promise<InterpretarMovimientoResultadoDTO> {
    return this.leerComprobanteIAUC.ejecutar(entrada);
  }

  async consultarAsistenteOperativoIA(
    input: AsistirOperativoInput,
  ): Promise<DiagnosticoGuardiaDTO> {
    return this.asistirOperativoIAUC.ejecutar(input);
  }

  async registrarIncidenciaTurno(
    input: RegistrarIncidenciaTurnoInput,
  ): Promise<IncidenciaDTO> {
    return this.registrarIncidenciaTurnoUC.ejecutar(input);
  }

  async listarIncidencias(
    input: ListarIncidenciasInput,
  ): Promise<ListarIncidenciasResultadoDTO> {
    return this.listarIncidenciasUC.ejecutar(input);
  }

  async resolverIncidencia(
    input: ResolverIncidenciaInput,
  ): Promise<IncidenciaDTO> {
    return this.resolverIncidenciaUC.ejecutar(input);
  }
}

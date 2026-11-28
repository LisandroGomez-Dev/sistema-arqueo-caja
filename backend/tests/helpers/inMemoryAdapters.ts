import bcrypt from 'bcryptjs';
import type { ArqueoCierreDTO } from '../../src/application/dto/ArqueoDTO.js';
import {
  construirPropuestaCargaDeterministica,
  DiagnosticoGuardia,
  type EntradaAsistenteOperativoIA,
  type EntradaImagenComprobanteIA,
  type EntradaTextoVozIA,
  type PropuestaCargaIA,
} from '../../src/application/dto/CopilotoDTO.js';
import type { IncidenciaDTO } from '../../src/application/dto/IncidenciaDTO.js';
import type { MovimientoDTO } from '../../src/application/dto/MovimientoDTO.js';
import type {
  CajaConEstadoDTO,
  ConfiguracionPublicaDTO,
  OperadorPublicoDTO,
  TurnoActivoDTO,
} from '../../src/application/dto/TurnoActivoDTO.js';
import type {
  ArqueoRepositoryPort,
  FiltroListarArqueos,
} from '../../src/application/ports/out/ArqueoRepositoryPort.js';
import type { CajaRepositoryPort } from '../../src/application/ports/out/CajaRepositoryPort.js';
import type { ConfiguracionRepositoryPort } from '../../src/application/ports/out/ConfiguracionRepositoryPort.js';
import type { CopilotoIA } from '../../src/application/ports/out/CopilotoIA.js';
import type {
  FiltroListarIncidencias,
  IncidenciaRepositoryPort,
} from '../../src/application/ports/out/IncidenciaRepositoryPort.js';
import type { MetodoPagoRepositoryPort } from '../../src/application/ports/out/MetodoPagoRepositoryPort.js';
import type { MovimientoRepositoryPort } from '../../src/application/ports/out/MovimientoRepositoryPort.js';
import type { PinHasherPort } from '../../src/application/ports/out/PinHasherPort.js';
import type { TurnoRepositoryPort } from '../../src/application/ports/out/TurnoRepositoryPort.js';
import type {
  UsuarioConHash,
  UsuarioRepositoryPort,
} from '../../src/application/ports/out/UsuarioRepositoryPort.js';
import type { ArqueoCierre } from '../../src/domain/entities/ArqueoCierre.js';
import { Caja } from '../../src/domain/entities/Caja.js';
import { ConfiguracionCaja } from '../../src/domain/entities/ConfiguracionCaja.js';
import type { IncidenciaTurno } from '../../src/domain/entities/IncidenciaTurno.js';
import { MetodoPago } from '../../src/domain/entities/MetodoPago.js';
import type { MovimientoCaja } from '../../src/domain/entities/MovimientoCaja.js';
import type { TurnoCaja } from '../../src/domain/entities/TurnoCaja.js';
import { Usuario } from '../../src/domain/entities/Usuario.js';
import {
  CajaNoEncontradaError,
  CajaOcupadaError,
  CopilotoIANoDisponibleError,
  TurnoCerradoError,
  TurnoNoEncontradoError,
  TurnoYaAbiertoError,
  UsuarioNoEncontradoError,
} from '../../src/domain/errors/DominioError.js';
import { Dinero } from '../../src/domain/value-objects/Dinero.js';

export const TEST_IDS = {
  cajero1: '11111111-1111-4111-8111-111111111111',
  cajero2: '11111111-1111-4111-8111-111111111112',
  encargado: '22222222-2222-4222-8222-222222222222',
  caja1: '55555555-5555-4555-8555-555555555501',
  caja2: '55555555-5555-4555-8555-555555555502',
  caja3: '55555555-5555-4555-8555-555555555503',
  caja4: '55555555-5555-4555-8555-555555555504',
} as const;

export class InMemoryUsuarioRepository implements UsuarioRepositoryPort {
  private readonly registros: Array<{ usuario: Usuario; pinAccesoHash: string }> = [];

  constructor() {
    this.registros.push(
      {
        usuario: new Usuario({
          idUsuario: TEST_IDS.cajero1,
          nombreCompleto: 'Lucas Gómez',
          rolUsuario: 'CAJERO',
          estaActivo: true,
          fechaAlta: new Date('2026-11-27T09:00:00.000Z'),
        }),
        pinAccesoHash: bcrypt.hashSync('1234', 4),
      },
      {
        usuario: new Usuario({
          idUsuario: TEST_IDS.cajero2,
          nombreCompleto: 'Sofía Pérez',
          rolUsuario: 'CAJERO',
          estaActivo: true,
          fechaAlta: new Date('2026-11-27T09:00:00.000Z'),
        }),
        pinAccesoHash: bcrypt.hashSync('4321', 4),
      },
      {
        usuario: new Usuario({
          idUsuario: TEST_IDS.encargado,
          nombreCompleto: 'Martín Ruiz',
          rolUsuario: 'ENCARGADO',
          estaActivo: true,
          fechaAlta: new Date('2026-11-27T09:00:00.000Z'),
        }),
        pinAccesoHash: bcrypt.hashSync('5678', 4),
      },
    );
  }

  async listarActivos(): Promise<OperadorPublicoDTO[]> {
    return this.registros
      .filter((r) => r.usuario.estaActivo)
      .map((r) => ({
        id_usuario: r.usuario.idUsuario,
        nombre_completo: r.usuario.nombreCompleto,
        rol_usuario: r.usuario.rolUsuario,
      }));
  }

  async buscarPorId(idUsuario: string): Promise<Usuario | null> {
    return (
      this.registros.find((r) => r.usuario.idUsuario === idUsuario)?.usuario ??
      null
    );
  }

  async buscarPorIdConHash(idUsuario: string): Promise<UsuarioConHash | null> {
    const found = this.registros.find((r) => r.usuario.idUsuario === idUsuario);
    if (!found) return null;
    return {
      usuario: found.usuario,
      pinAccesoHash: found.pinAccesoHash,
    };
  }
}

export class InMemoryConfiguracionRepository
  implements ConfiguracionRepositoryPort
{
  private configuracion: ConfiguracionCaja = new ConfiguracionCaja({
    idConfiguracion: '33333333-3333-4333-8333-333333333333',
    nombreComercio: 'Supermercado Mayorista — Sucursal Centro',
    multiploRedondeoEfectivo: Dinero.cero(),
    idUsuarioActualizacion: TEST_IDS.encargado,
    fechaUltimaActualizacion: new Date('2026-11-27T09:00:00.000Z'),
  });

  async obtenerActual(): Promise<ConfiguracionCaja | null> {
    return this.configuracion;
  }

  async guardarActualizacion(
    config: ConfiguracionCaja,
  ): Promise<ConfiguracionCaja> {
    this.configuracion = config;
    return this.configuracion;
  }
}

export class InMemoryMetodoPagoRepository implements MetodoPagoRepositoryPort {
  readonly metodos: MetodoPago[] = [
    new MetodoPago({
      idMetodoPago: '44444444-4444-4444-8444-444444444441',
      codigoMetodo: 'EFECTIVO',
      nombreMetodo: 'Efectivo',
      permiteRedondeo: true,
      estaActivo: true,
    }),
    new MetodoPago({
      idMetodoPago: '44444444-4444-4444-8444-444444444442',
      codigoMetodo: 'QR_TRANSFERENCIA',
      nombreMetodo: 'QR / Transferencia',
      permiteRedondeo: false,
      estaActivo: true,
    }),
    new MetodoPago({
      idMetodoPago: '44444444-4444-4444-8444-444444444443',
      codigoMetodo: 'TARJETA',
      nombreMetodo: 'Tarjeta Débito / Crédito',
      permiteRedondeo: false,
      estaActivo: true,
    }),
  ];

  async buscarActivoPorCodigo(codigoMetodo: string): Promise<MetodoPago | null> {
    return (
      this.metodos.find(
        (m) =>
          m.estaActivo &&
          m.codigoMetodo.toUpperCase() === codigoMetodo.trim().toUpperCase(),
      ) ?? null
    );
  }

  buscarPorId(idMetodoPago: string): MetodoPago | undefined {
    return this.metodos.find((m) => m.idMetodoPago === idMetodoPago);
  }

  async listarActivos(): Promise<MetodoPago[]> {
    return this.metodos.filter((m) => m.estaActivo);
  }
}

export class InMemoryMovimientoRepository implements MovimientoRepositoryPort {
  readonly movimientos: MovimientoCaja[] = [];

  constructor(
    private readonly metodoPagoRepo: InMemoryMetodoPagoRepository,
    private readonly usuarioRepo: UsuarioRepositoryPort,
  ) {}

  private async aDTO(m: MovimientoCaja): Promise<MovimientoDTO> {
    const metodo = this.metodoPagoRepo.buscarPorId(m.idMetodoPago)!;
    const usuarioReg = (await this.usuarioRepo.buscarPorId(m.idUsuarioRegistro))!;
    const usuarioAnul = m.idUsuarioAnulacion
      ? await this.usuarioRepo.buscarPorId(m.idUsuarioAnulacion)
      : null;

    return {
      id_movimiento: m.idMovimiento,
      id_turno: m.idTurno,
      tipo_movimiento: m.tipoMovimiento,
      monto_operacion: m.montoOperacion.aString(),
      concepto_descripcion: m.conceptoDescripcion,
      origen_carga: m.origenCarga,
      url_comprobante: m.urlComprobante,
      estado_movimiento: m.estadoMovimiento,
      motivo_anulacion: m.motivoAnulacion,
      fecha_hora_anulacion: m.fechaHoraAnulacion
        ? m.fechaHoraAnulacion.toISOString()
        : null,
      fecha_hora_registro: m.fechaHoraRegistro.toISOString(),
      metodo_pago: {
        id_metodo_pago: metodo.idMetodoPago,
        codigo_metodo: metodo.codigoMetodo,
        nombre_metodo: metodo.nombreMetodo,
      },
      usuario_registro: {
        id_usuario: usuarioReg.idUsuario,
        nombre_completo: usuarioReg.nombreCompleto,
        rol_usuario: usuarioReg.rolUsuario,
      },
      usuario_anulacion: usuarioAnul
        ? {
            id_usuario: usuarioAnul.idUsuario,
            nombre_completo: usuarioAnul.nombreCompleto,
            rol_usuario: usuarioAnul.rolUsuario,
          }
        : null,
    };
  }

  async buscarPorId(idMovimiento: string): Promise<MovimientoCaja | null> {
    return (
      this.movimientos.find((m) => m.idMovimiento === idMovimiento) ?? null
    );
  }

  async guardar(movimiento: MovimientoCaja): Promise<MovimientoDTO> {
    this.movimientos.push(movimiento);
    return this.aDTO(movimiento);
  }

  async actualizarAnulacion(movimiento: MovimientoCaja): Promise<MovimientoDTO> {
    return this.aDTO(movimiento);
  }

  async anularYReemplazar(
    movimientoAnulado: MovimientoCaja,
    movimientoReemplazo: MovimientoCaja,
  ): Promise<{
    movimiento: MovimientoDTO;
    movimientoReemplazo: MovimientoDTO;
  }> {
    this.movimientos.push(movimientoReemplazo);
    const [movimiento, reemplazoDTO] = await Promise.all([
      this.aDTO(movimientoAnulado),
      this.aDTO(movimientoReemplazo),
    ]);
    return { movimiento, movimientoReemplazo: reemplazoDTO };
  }

  async listarPorTurno(idTurno: string): Promise<MovimientoDTO[]> {
    const filtrados = this.movimientos
      .filter((m) => m.idTurno === idTurno)
      .sort(
        (a, b) =>
          b.fechaHoraRegistro.getTime() - a.fechaHoraRegistro.getTime(),
      );
    return Promise.all(filtrados.map((m) => this.aDTO(m)));
  }

  obtenerEntidadesActivasPorTurno(idTurno: string): MovimientoCaja[] {
    return this.movimientos.filter(
      (m) => m.idTurno === idTurno && m.estaActivo(),
    );
  }
}

export class InMemoryCajaRepository implements CajaRepositoryPort {
  private readonly cajas: Caja[] = [
    new Caja({
      idCaja: TEST_IDS.caja1,
      numeroCaja: 1,
      nombreCaja: 'Caja 1 — Línea Principal',
      estaActiva: true,
    }),
    new Caja({
      idCaja: TEST_IDS.caja2,
      numeroCaja: 2,
      nombreCaja: 'Caja 2 — Línea Principal',
      estaActiva: true,
    }),
    new Caja({
      idCaja: TEST_IDS.caja3,
      numeroCaja: 3,
      nombreCaja: 'Caja 3 — Caja Rápida',
      estaActiva: true,
    }),
    new Caja({
      idCaja: TEST_IDS.caja4,
      numeroCaja: 4,
      nombreCaja: 'Caja 4 — Mayorista',
      estaActiva: true,
    }),
  ];

  private turnoRepo?: InMemoryTurnoRepository;

  vincularTurnoRepo(turnoRepo: InMemoryTurnoRepository): void {
    this.turnoRepo = turnoRepo;
  }

  async buscarPorId(idCaja: string): Promise<Caja | null> {
    return this.cajas.find((c) => c.idCaja === idCaja) ?? null;
  }

  async listarActivasConEstado(): Promise<CajaConEstadoDTO[]> {
    const abiertos = this.turnoRepo
      ? await this.turnoRepo.listarTurnosAbiertos()
      : [];

    return this.cajas
      .filter((c) => c.estaActiva)
      .map((c) => {
        const turno = abiertos.find((t) => t.caja.id_caja === c.idCaja);
        return {
          id_caja: c.idCaja,
          numero_caja: c.numeroCaja,
          nombre_caja: c.nombreCaja,
          estado_caja: turno ? 'OCUPADA' : 'LIBRE',
          turno_activo: turno
            ? {
                id_turno: turno.id_turno,
                fecha_hora_apertura: turno.fecha_hora_apertura,
                fondo_inicial_efectivo: turno.fondo_inicial_efectivo,
                usuario_apertura: turno.usuario_apertura,
              }
            : null,
        };
      });
  }
}

export class InMemoryTurnoRepository implements TurnoRepositoryPort {
  readonly turnos: TurnoCaja[] = [];

  constructor(
    private readonly usuarioRepo: UsuarioRepositoryPort,
    private readonly cajaRepo: CajaRepositoryPort,
    private readonly configRepo: ConfiguracionRepositoryPort,
    private readonly metodoPagoRepo: InMemoryMetodoPagoRepository,
    private readonly movimientoRepo: InMemoryMovimientoRepository,
  ) {}

  async buscarPorId(idTurno: string): Promise<TurnoCaja | null> {
    return this.turnos.find((t) => t.idTurno === idTurno) ?? null;
  }

  async buscarTurnoAbiertoPorUsuario(idUsuario: string): Promise<TurnoCaja | null> {
    return (
      this.turnos.find(
        (t) =>
          t.idUsuarioApertura === idUsuario &&
          t.obtenerCodigoEstado() === 'ABIERTO',
      ) ?? null
    );
  }

  async buscarTurnoAbiertoPorCaja(idCaja: string): Promise<TurnoCaja | null> {
    return (
      this.turnos.find(
        (t) => t.idCaja === idCaja && t.obtenerCodigoEstado() === 'ABIERTO',
      ) ?? null
    );
  }

  async listarTurnosAbiertos(): Promise<TurnoActivoDTO[]> {
    const abiertos = this.turnos.filter(
      (t) => t.obtenerCodigoEstado() === 'ABIERTO',
    );
    const resumenes = await Promise.all(
      abiertos.map((t) => this.obtenerResumenTurnoActivo(t)),
    );
    return resumenes.sort((a, b) => a.caja.numero_caja - b.caja.numero_caja);
  }

  async guardarNuevoTurno(turno: TurnoCaja): Promise<TurnoCaja> {
    if (await this.buscarTurnoAbiertoPorUsuario(turno.idUsuarioApertura)) {
      throw new TurnoYaAbiertoError();
    }
    if (await this.buscarTurnoAbiertoPorCaja(turno.idCaja)) {
      throw new CajaOcupadaError();
    }
    this.turnos.push(turno);
    return turno;
  }

  async obtenerResumenTurnoActivo(turno: TurnoCaja): Promise<TurnoActivoDTO> {
    const [usuario, caja, config] = await Promise.all([
      this.usuarioRepo.buscarPorId(turno.idUsuarioApertura),
      this.cajaRepo.buscarPorId(turno.idCaja),
      this.configRepo.obtenerActual(),
    ]);

    if (!usuario) {
      throw new UsuarioNoEncontradoError();
    }
    if (!caja) {
      throw new CajaNoEncontradaError();
    }

    const configuracionPublica: ConfiguracionPublicaDTO = config
      ? {
          nombre_comercio: config.nombreComercio,
          multiplo_redondeo_efectivo: config
            .getMultiploRedondeoEfectivo()
            .aString(),
        }
      : {
          nombre_comercio: 'Comercio ArqueoCaja',
          multiplo_redondeo_efectivo: '0.00',
        };

    const movsActivos = this.movimientoRepo.obtenerEntidadesActivasPorTurno(
      turno.idTurno,
    );

    return {
      id_turno: turno.idTurno,
      estado_turno: turno.obtenerCodigoEstado(),
      fondo_inicial_efectivo: turno.fondoInicialEfectivo.aString(),
      fecha_hora_apertura: turno.fechaHoraApertura.toISOString(),
      fecha_hora_cierre: turno.fechaHoraCierre
        ? turno.fechaHoraCierre.toISOString()
        : null,
      caja: {
        id_caja: caja.idCaja,
        numero_caja: caja.numeroCaja,
        nombre_caja: caja.nombreCaja,
      },
      usuario_apertura: {
        id_usuario: usuario.idUsuario,
        nombre_completo: usuario.nombreCompleto,
        rol_usuario: usuario.rolUsuario,
      },
      subtotales_por_metodo: this.metodoPagoRepo.metodos.map((m) => {
        let acumulado = turno.calcularEsperadoInicialPorMetodo(m);
        for (const mov of movsActivos) {
          if (mov.idMetodoPago !== m.idMetodoPago) continue;
          acumulado = acumulado.sumar(mov.obtenerImporteConSigno());
        }
        return {
          id_metodo_pago: m.idMetodoPago,
          codigo_metodo: m.codigoMetodo,
          nombre_metodo: m.nombreMetodo,
          permite_redondeo: m.permiteRedondeo,
          monto_esperado: acumulado.aString(),
        };
      }),
      configuracion: configuracionPublica,
    };
  }
}

export class InMemoryPinHasher implements PinHasherPort {
  async verificar(pinPlano: string, hash: string): Promise<boolean> {
    return bcrypt.compare(pinPlano, hash);
  }
}

export class InMemoryArqueoRepository implements ArqueoRepositoryPort {
  readonly arqueos: ArqueoCierreDTO[] = [];

  constructor(
    private readonly turnoRepo: InMemoryTurnoRepository,
    private readonly usuarioRepo: UsuarioRepositoryPort,
    private readonly cajaRepo: CajaRepositoryPort,
    private readonly configRepo: ConfiguracionRepositoryPort,
  ) {}

  async guardarCierreAtomico(
    turnoCerrado: TurnoCaja,
    arqueo: ArqueoCierre,
  ): Promise<ArqueoCierreDTO> {
    const turnoAlmacenado = await this.turnoRepo.buscarPorId(turnoCerrado.idTurno);
    if (!turnoAlmacenado) {
      throw new TurnoNoEncontradoError();
    }

    if (this.arqueos.some((a) => a.id_turno === arqueo.idTurno)) {
      throw new TurnoCerradoError();
    }

    const [usuarioApertura, usuarioCierre, caja, config] = await Promise.all([
      this.usuarioRepo.buscarPorId(turnoCerrado.idUsuarioApertura),
      this.usuarioRepo.buscarPorId(arqueo.idUsuarioCierre),
      this.cajaRepo.buscarPorId(turnoCerrado.idCaja),
      this.configRepo.obtenerActual(),
    ]);

    if (!usuarioApertura || !usuarioCierre) {
      throw new UsuarioNoEncontradoError();
    }
    if (!caja) {
      throw new CajaNoEncontradaError();
    }

    const dto: ArqueoCierreDTO = {
      id_arqueo: arqueo.idArqueo,
      id_turno: arqueo.idTurno,
      nombre_comercio: config?.nombreComercio ?? 'Comercio ArqueoCaja',
      caja: {
        id_caja: caja.idCaja,
        numero_caja: caja.numeroCaja,
        nombre_caja: caja.nombreCaja,
      },
      usuario_apertura: {
        id_usuario: usuarioApertura.idUsuario,
        nombre_completo: usuarioApertura.nombreCompleto,
        rol_usuario: usuarioApertura.rolUsuario,
      },
      usuario_cierre: {
        id_usuario: usuarioCierre.idUsuario,
        nombre_completo: usuarioCierre.nombreCompleto,
        rol_usuario: usuarioCierre.rolUsuario,
      },
      fondo_inicial_efectivo: turnoCerrado.fondoInicialEfectivo.aString(),
      fecha_hora_apertura: turnoCerrado.fechaHoraApertura.toISOString(),
      fecha_hora_cierre: (
        turnoCerrado.fechaHoraCierre ?? arqueo.fechaHoraCierre
      ).toISOString(),
      multiplo_redondeo_aplicado: arqueo.multiploRedondeoAplicado.aString(),
      total_esperado_general: arqueo.totalEsperadoGeneral.aString(),
      total_declarado_general: arqueo.totalDeclaradoGeneral.aString(),
      ajuste_redondeo_total: arqueo.ajusteRedondeoTotal.aString(),
      diferencia_real_total: arqueo.diferenciaRealTotal.aString(),
      estado_resultado: arqueo.obtenerEstadoResultado(),
      alerta_posible_reclamo_cliente:
        arqueo.requiereAlertaPosibleReclamoCliente(),
      observaciones_cierre: arqueo.observacionesCierre,
      detalles: arqueo.detalles.map((d) => ({
        id_detalle_arqueo: d.idDetalleArqueo,
        id_metodo_pago: d.metodoPago.idMetodoPago,
        codigo_metodo: d.metodoPago.codigoMetodo,
        nombre_metodo: d.metodoPago.nombreMetodo,
        permite_redondeo: d.metodoPago.permiteRedondeo,
        monto_esperado: d.montoEsperado.aString(),
        monto_declarado: d.montoDeclarado.aString(),
        ajuste_redondeo: d.ajusteRedondeo.aString(),
        diferencia_real: d.diferenciaReal.aString(),
      })),
    };

    this.arqueos.push(dto);
    return dto;
  }

  async buscarPorId(idArqueo: string): Promise<ArqueoCierreDTO | null> {
    return this.arqueos.find((a) => a.id_arqueo === idArqueo) ?? null;
  }

  async listar(filtro: FiltroListarArqueos): Promise<ArqueoCierreDTO[]> {
    return this.arqueos
      .filter((a) => {
        const fechaCierre = new Date(a.fecha_hora_cierre).getTime();
        if (filtro.fechaDesde && fechaCierre < filtro.fechaDesde.getTime()) {
          return false;
        }
        if (filtro.fechaHasta && fechaCierre > filtro.fechaHasta.getTime()) {
          return false;
        }
        if (
          filtro.idUsuarioOperador &&
          a.usuario_apertura.id_usuario !== filtro.idUsuarioOperador
        ) {
          return false;
        }
        if (filtro.idCaja && a.caja.id_caja !== filtro.idCaja) {
          return false;
        }
        return true;
      })
      .sort(
        (a, b) =>
          new Date(b.fecha_hora_cierre).getTime() -
          new Date(a.fecha_hora_cierre).getTime(),
      );
  }
}

export class InMemoryCopilotoIA implements CopilotoIA {
  simularError503 = false;
  simularBajaConfianza = false;

  async interpretarTextoOVoz(
    entrada: EntradaTextoVozIA,
  ): Promise<PropuestaCargaIA> {
    if (this.simularError503) {
      throw new CopilotoIANoDisponibleError();
    }

    const texto = (entrada.texto ?? 'dictado por voz').toLowerCase();
    const esEgreso = /sal[ií]o|pagu[eé]|sodero|proveedor|flete|egreso/.test(
      texto,
    );
    const esQr = /qr|transferencia|mercado pago|\bmp\b|alias/.test(texto);
    const esTarjeta = /tarjeta|d[eé]bito|cr[eé]dito|posnet/.test(texto);

    const confianza = this.simularBajaConfianza ? 0.65 : 0.94;
    const metodoBase = esQr
      ? 'QR_TRANSFERENCIA'
      : esTarjeta
        ? 'TARJETA'
        : 'EFECTIVO';

    // Soporte de prueba para frases multi-importe con "1k, 2k y 5k"
    const matchesK = Array.from(texto.matchAll(/(\d+(?:[.,]\d+)?)\s*k\b/g));
    if (matchesK.length >= 2) {
      const itemsDetectados = matchesK.map((m, idx) => ({
        descripcion: `Producto ${idx + 1}`,
        cantidad: 1,
        precio_unitario: String(Number(m[1]!.replace(',', '.')) * 1000),
        codigo_metodo_pago: null,
      }));

      return construirPropuestaCargaDeterministica({
        tipoMovimiento: esEgreso ? 'EGRESO' : 'INGRESO',
        montoOperacion: '0.00',
        codigoMetodoPago: metodoBase,
        conceptoDescripcion: null,
        confianza,
        requiereRevision: confianza < 0.8,
        advertencia:
          confianza < 0.8
            ? 'Revisá los campos sugeridos antes de confirmar.'
            : null,
        itemsDetectados,
        pagosDivididos: [],
      });
    }

    const matchMonto = /(\d+(?:[.,]\d{1,2})?)/.exec(texto);
    const montoOperacion = matchMonto
      ? matchMonto[1]!.replace(',', '.')
      : '0.00';
    const requiereRevision = confianza < 0.8 || montoOperacion === '0.00';

    return construirPropuestaCargaDeterministica({
      tipoMovimiento: esEgreso ? 'EGRESO' : 'INGRESO',
      montoOperacion,
      codigoMetodoPago: metodoBase,
      conceptoDescripcion:
        entrada.texto?.trim() || 'Movimiento dictado por voz',
      confianza,
      requiereRevision,
      advertencia: requiereRevision
        ? 'Revisá los campos sugeridos antes de confirmar.'
        : null,
    });
  }

  async leerComprobante(
    entrada: EntradaImagenComprobanteIA,
  ): Promise<PropuestaCargaIA> {
    if (this.simularError503) {
      throw new CopilotoIANoDisponibleError();
    }

    const nota = (entrada.notaOpcional ?? '').toLowerCase();
    const esEgreso = /proveedor|compra|gasto|egreso|factura/.test(nota);
    const confianza = this.simularBajaConfianza ? 0.58 : 0.95;

    return construirPropuestaCargaDeterministica({
      tipoMovimiento: esEgreso ? 'EGRESO' : 'INGRESO',
      montoOperacion: '14500.00',
      codigoMetodoPago: esEgreso ? 'EFECTIVO' : 'QR_TRANSFERENCIA',
      conceptoDescripcion:
        entrada.notaOpcional?.trim() || 'Transferencia comprobante Mercado Pago',
      confianza,
      requiereRevision: confianza < 0.8,
      advertencia:
        confianza < 0.8
          ? 'Imagen parcialmente borrosa: verificá el importe del comprobante.'
          : null,
      metadatosComprobante: {
        fecha_detectada: '28/11/2026 15:10',
        emisor_o_referencia: esEgreso
          ? 'Distribuidora Mayorista'
          : 'Mercado Pago · Juan Perez',
        numero_comprobante: 'OP-984512',
      },
    });
  }

  async asistirOperacion24x7(
    entrada: EntradaAsistenteOperativoIA,
  ): Promise<DiagnosticoGuardia> {
    if (this.simularError503) {
      throw new CopilotoIANoDisponibleError();
    }

    const consulta = entrada.consulta.toLowerCase();
    const causas: string[] = [];

    for (const mov of entrada.contextoTurno.ultimosMovimientos) {
      const concepto = (mov.conceptoDescripcion ?? '').toLowerCase();
      if (
        mov.codigoMetodoPago === 'EFECTIVO' &&
        /transferencia|qr|mercado pago|\bmp\b/.test(concepto)
      ) {
        causas.push(
          `Movimiento de $${mov.montoOperacion} cargado en EFECTIVO con concepto "${mov.conceptoDescripcion}".`,
        );
      }
    }

    if (/descuadre|falta|sobra|diferencia/.test(consulta)) {
      return new DiagnosticoGuardia({
        respuestaOperativa:
          causas.length > 0
            ? 'Revisé los movimientos del turno y encontré posibles inconsistencias de método de pago que explican el descuadre.'
            : 'Revisá los totales por método y registrá un Parte de Incidencia si la diferencia persiste.',
        posiblesCausasDescuadre: causas,
        borradorIncidencia: {
          categoria_incidencia: 'DESCUADRE',
          detalle_incidencia: `Descuadre reportado en Caja #${entrada.contextoTurno.numeroCaja}: ${entrada.consulta.trim()}`,
        },
      });
    }

    if (/posnet|tarjeta|d[eé]bito|cr[eé]dito/.test(consulta)) {
      return new DiagnosticoGuardia({
        respuestaOperativa:
          '1) Pedí captura o foto del comprobante bancario al cliente.\n2) No dupliques el cobro en caja hasta verificar acreditación.\n3) Guardá este Parte de Incidencia para que Administración concilie al cierre.',
        posiblesCausasDescuadre: causas,
        borradorIncidencia: {
          categoria_incidencia: 'POSNET',
          detalle_incidencia: `Falla de posnet reportada en Caja #${entrada.contextoTurno.numeroCaja}: ${entrada.consulta.trim()}`,
        },
      });
    }

    if (/qr|transferencia|mercado pago|demor/.test(consulta)) {
      return new DiagnosticoGuardia({
        respuestaOperativa:
          '1) Solicitá el número de operación/COELSA del comprobante.\n2) Dejá constancia en el Parte de Incidencia antes de cerrar el turno.',
        posiblesCausasDescuadre: causas,
        borradorIncidencia: {
          categoria_incidencia: 'QR_PENDIENTE',
          detalle_incidencia: `Transferencia QR pendiente en Caja #${entrada.contextoTurno.numeroCaja}: ${entrada.consulta.trim()}`,
        },
      });
    }

    return new DiagnosticoGuardia({
      respuestaOperativa:
        causas.length > 0
          ? 'Revisé los movimientos del turno y encontré posibles inconsistencias de método de pago que explican el descuadre.'
          : 'Revisá los totales por método y registrá un Parte de Incidencia si la diferencia persiste.',
      posiblesCausasDescuadre: causas,
      borradorIncidencia: {
        categoria_incidencia: 'DESCUADRE',
        detalle_incidencia: `Descuadre o consulta operativa en Caja #${entrada.contextoTurno.numeroCaja}: ${entrada.consulta.trim()}`,
      },
    });
  }
}

export class InMemoryIncidenciaRepository implements IncidenciaRepositoryPort {
  readonly incidencias: IncidenciaTurno[] = [];

  constructor(
    private readonly turnoRepo: InMemoryTurnoRepository,
    private readonly usuarioRepo: InMemoryUsuarioRepository,
    private readonly cajaRepo: InMemoryCajaRepository,
  ) {}

  private async mapearDTO(inc: IncidenciaTurno): Promise<IncidenciaDTO> {
    const turno = await this.turnoRepo.buscarPorId(inc.idTurno);
    const caja = turno ? await this.cajaRepo.buscarPorId(turno.idCaja) : null;
    const usuarioRep = await this.usuarioRepo.buscarPorId(inc.idUsuarioReporte);
    const idRes = inc.getIdUsuarioResolucion();
    const usuarioRes = idRes ? await this.usuarioRepo.buscarPorId(idRes) : null;

    return {
      id_incidencia: inc.idIncidencia,
      id_turno: inc.idTurno,
      caja: caja
        ? {
            id_caja: caja.idCaja,
            numero_caja: caja.numeroCaja,
            nombre_caja: caja.nombreCaja,
          }
        : {
            id_caja: turno?.idCaja ?? 'caja-1',
            numero_caja: 1,
            nombre_caja: 'Caja 1',
          },
      categoria_incidencia: inc.categoriaIncidencia,
      detalle_incidencia: inc.detalleIncidencia,
      estado_incidencia: inc.getEstado(),
      fecha_hora_reporte: inc.fechaHoraReporte.toISOString(),
      fecha_hora_resolucion: inc.getFechaHoraResolucion()?.toISOString() ?? null,
      usuario_reporte: {
        id_usuario: inc.idUsuarioReporte,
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
    this.incidencias.push(incidencia);
    return this.mapearDTO(incidencia);
  }

  async buscarPorId(idIncidencia: string): Promise<IncidenciaTurno | null> {
    return (
      this.incidencias.find((i) => i.idIncidencia === idIncidencia) ?? null
    );
  }

  async marcarResuelta(incidencia: IncidenciaTurno): Promise<IncidenciaDTO> {
    return this.mapearDTO(incidencia);
  }

  async listar(filtro: FiltroListarIncidencias): Promise<IncidenciaDTO[]> {
    const filtradas = this.incidencias
      .filter((i) => {
        if (filtro.idTurno && i.idTurno !== filtro.idTurno) return false;
        if (
          filtro.estadoIncidencia &&
          i.getEstado() !== filtro.estadoIncidencia
        ) {
          return false;
        }
        if (
          filtro.categoriaIncidencia &&
          i.categoriaIncidencia !== filtro.categoriaIncidencia
        ) {
          return false;
        }
        return true;
      })
      .sort((a, b) => {
        if (a.getEstado() !== b.getEstado()) {
          return a.getEstado() === 'PENDIENTE' ? -1 : 1;
        }
        return b.fechaHoraReporte.getTime() - a.fechaHoraReporte.getTime();
      });

    return Promise.all(filtradas.map((i) => this.mapearDTO(i)));
  }
}

export function crearContextoEnMemoria() {
  const usuarioRepo = new InMemoryUsuarioRepository();
  const configRepo = new InMemoryConfiguracionRepository();
  const cajaRepo = new InMemoryCajaRepository();
  const metodoPagoRepo = new InMemoryMetodoPagoRepository();
  const movimientoRepo = new InMemoryMovimientoRepository(
    metodoPagoRepo,
    usuarioRepo,
  );
  const turnoRepo = new InMemoryTurnoRepository(
    usuarioRepo,
    cajaRepo,
    configRepo,
    metodoPagoRepo,
    movimientoRepo,
  );
  cajaRepo.vincularTurnoRepo(turnoRepo);
  const arqueoRepo = new InMemoryArqueoRepository(
    turnoRepo,
    usuarioRepo,
    cajaRepo,
    configRepo,
  );
  const incidenciaRepo = new InMemoryIncidenciaRepository(
    turnoRepo,
    usuarioRepo,
    cajaRepo,
  );
  const copilotoIA = new InMemoryCopilotoIA();
  const pinHasher = new InMemoryPinHasher();

  return {
    usuarioRepo,
    configRepo,
    cajaRepo,
    metodoPagoRepo,
    movimientoRepo,
    turnoRepo,
    arqueoRepo,
    incidenciaRepo,
    copilotoIA,
    pinHasher,
  };
}

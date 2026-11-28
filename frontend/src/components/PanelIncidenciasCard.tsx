import {
  CheckCircle2,
  Clock,
  Loader2,
  RefreshCw,
  ShieldAlert,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { formatearFechaHoraArgentina } from '../lib/formatMoney';
import {
  ApiError,
  obtenerIncidenciasEncargado,
  resolverIncidenciaEncargado,
  type CategoriaIncidencia,
  type EstadoIncidencia,
  type IncidenciaTurno,
  type ListarIncidenciasResultado,
} from '../services/api';

const CATEGORIA_LABELS: Record<CategoriaIncidencia, string> = {
  POSNET: 'POSNET / Tarjeta',
  QR_PENDIENTE: 'QR / Transferencia',
  DESCUADRE: 'Descuadre',
  SISTEMA: 'Sistema / Red',
  OTRO: 'Otro',
};

export function PanelIncidenciasCard() {
  const [estadoFiltro, setEstadoFiltro] = useState<EstadoIncidencia | ''>('');
  const [categoriaFiltro, setCategoriaFiltro] = useState<
    CategoriaIncidencia | ''
  >('');
  const [data, setData] = useState<ListarIncidenciasResultado | null>(null);
  const [cargando, setCargando] = useState(true);
  const [resolviendoId, setResolviendoId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const cargar = useCallback(async () => {
    setError(null);
    try {
      const res = await obtenerIncidenciasEncargado({
        estado_incidencia: estadoFiltro,
        categoria_incidencia: categoriaFiltro,
      });
      setData(res);
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : 'No se pudieron consultar las incidencias de turno.',
      );
    } finally {
      setCargando(false);
    }
  }, [estadoFiltro, categoriaFiltro]);

  useEffect(() => {
    void cargar();
  }, [cargar]);

  async function manejarResolver(incidencia: IncidenciaTurno) {
    if (incidencia.estado_incidencia === 'RESUELTA') return;
    setResolviendoId(incidencia.id_incidencia);
    setError(null);

    try {
      const { incidencia: actualizada } = await resolverIncidenciaEncargado(
        incidencia.id_incidencia,
      );

      setData((prev) => {
        if (!prev) return prev;
        const nuevaLista = prev.incidencias
          .map((item) =>
            item.id_incidencia === actualizada.id_incidencia
              ? actualizada
              : item,
          )
          .filter((item) =>
            estadoFiltro ? item.estado_incidencia === estadoFiltro : true,
          );
        const pendientes = nuevaLista.filter(
          (i) => i.estado_incidencia === 'PENDIENTE',
        ).length;
        return {
          incidencias: nuevaLista,
          resumen: {
            total: nuevaLista.length,
            pendientes,
            resueltas: nuevaLista.length - pendientes,
          },
        };
      });
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : 'No se pudo marcar la incidencia como resuelta.',
      );
    } finally {
      setResolviendoId(null);
    }
  }

  const incidencias = data?.incidencias ?? [];
  const resumen = data?.resumen ?? { total: 0, pendientes: 0, resueltas: 0 };

  return (
    <section
      id="incidencias"
      className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-4"
    >
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
        <div className="flex items-start gap-2.5">
          <div className="p-2 rounded-lg bg-amber-50 text-amber-600 shrink-0">
            <ShieldAlert className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-base font-bold text-slate-900">
                Partes de Incidencia de Turno (RN-10)
              </h2>
              {resumen.pendientes > 0 ? (
                <span className="rounded-full bg-amber-100 border border-amber-200 px-2.5 py-0.5 text-[11px] font-bold text-amber-800">
                  {resumen.pendientes}{' '}
                  {resumen.pendientes === 1 ? 'pendiente' : 'pendientes'}
                </span>
              ) : (
                <span className="rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700">
                  Al día
                </span>
              )}
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              Contingencias reportadas desde mostrador o Asistente Operativo 24/7
              para seguimiento administrativo.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Filtrar por estado de incidencia"
            value={estadoFiltro}
            onChange={(e) =>
              setEstadoFiltro(e.target.value as EstadoIncidencia | '')
            }
            className="h-9 rounded-lg border border-slate-200 bg-slate-50 px-2.5 text-xs font-semibold text-slate-700 outline-none focus:border-indigo-500"
          >
            <option value="">Todos los estados</option>
            <option value="PENDIENTE">Pendientes</option>
            <option value="RESUELTA">Resueltas</option>
          </select>

          <select
            aria-label="Filtrar por categoría de incidencia"
            value={categoriaFiltro}
            onChange={(e) =>
              setCategoriaFiltro(e.target.value as CategoriaIncidencia | '')
            }
            className="h-9 rounded-lg border border-slate-200 bg-slate-50 px-2.5 text-xs font-semibold text-slate-700 outline-none focus:border-indigo-500"
          >
            <option value="">Todas las categorías</option>
            {(Object.keys(CATEGORIA_LABELS) as CategoriaIncidencia[]).map(
              (cat) => (
                <option key={cat} value={cat}>
                  {CATEGORIA_LABELS[cat]}
                </option>
              ),
            )}
          </select>

          <button
            type="button"
            onClick={() => void cargar()}
            className="h-9 inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 px-3 text-xs font-semibold text-slate-700 cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Actualizar</span>
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700">
          {error}
        </div>
      )}

      {cargando ? (
        <div className="py-8 flex items-center justify-center gap-2 text-xs text-slate-500">
          <Loader2 className="w-4 h-4 animate-spin text-indigo-600" />
          <span>Cargando partes de incidencia...</span>
        </div>
      ) : incidencias.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/70 p-6 text-center text-xs text-slate-500">
          No hay partes de incidencia registrados con los filtros actuales.
        </div>
      ) : (
        <div className="space-y-2.5">
          {incidencias.map((inc) => {
            const pendiente = inc.estado_incidencia === 'PENDIENTE';
            return (
              <div
                key={inc.id_incidencia}
                className={`rounded-xl border p-3.5 flex flex-col md:flex-row md:items-center md:justify-between gap-3 ${
                  pendiente
                    ? 'border-amber-200 bg-amber-50/35'
                    : 'border-slate-200 bg-slate-50/50'
                }`}
              >
                <div className="space-y-1.5 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                        pendiente
                          ? 'bg-amber-100 text-amber-800 border border-amber-200'
                          : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                      }`}
                    >
                      {pendiente ? (
                        <Clock className="w-3 h-3" />
                      ) : (
                        <CheckCircle2 className="w-3 h-3" />
                      )}
                      <span>{pendiente ? 'PENDIENTE' : 'RESUELTA'}</span>
                    </span>

                    <span className="rounded-md bg-slate-900 px-2 py-0.5 text-[10px] font-bold text-white">
                      {CATEGORIA_LABELS[inc.categoria_incidencia]}
                    </span>

                    <span className="text-xs font-semibold text-slate-700">
                      Caja #{inc.caja.numero_caja}
                    </span>

                    <span className="text-[11px] font-mono text-slate-500 tabular-nums">
                      {formatearFechaHoraArgentina(inc.fecha_hora_reporte)} hs
                    </span>
                  </div>

                  <p className="text-xs sm:text-sm text-slate-800 leading-relaxed">
                    {inc.detalle_incidencia}
                  </p>

                  <p className="text-[11px] text-slate-500">
                    Informó:{' '}
                    <strong className="text-slate-700">
                      {inc.usuario_reporte.nombre_completo}
                    </strong>
                    {!pendiente && inc.usuario_resolucion && (
                      <>
                        {' · '}Resolvió:{' '}
                        <strong className="text-emerald-700">
                          {inc.usuario_resolucion.nombre_completo}
                        </strong>
                        {inc.fecha_hora_resolucion && (
                          <span className="font-mono">
                            {' '}
                            (
                            {formatearFechaHoraArgentina(
                              inc.fecha_hora_resolucion,
                            )}{' '}
                            hs)
                          </span>
                        )}
                      </>
                    )}
                  </p>
                </div>

                {pendiente && (
                  <button
                    type="button"
                    disabled={resolviendoId === inc.id_incidencia}
                    onClick={() => void manejarResolver(inc)}
                    className="shrink-0 h-9 rounded-lg bg-emerald-600 hover:bg-emerald-700 px-3.5 text-xs font-semibold text-white inline-flex items-center justify-center gap-1.5 disabled:opacity-60 cursor-pointer"
                  >
                    {resolviendoId === inc.id_incidencia ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        <span>Resolviendo...</span>
                      </>
                    ) : (
                      <>
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>Marcar como resuelta</span>
                      </>
                    )}
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}

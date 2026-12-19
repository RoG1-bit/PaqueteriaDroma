import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  RefreshCw,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import {
  ESTADOS_PAQUETE,
  listarCierresPorFecha,
  listarPaquetesPorFecha,
} from '../../services/paquetesService';
import { getLocalDateKey } from '../../utils/dateHelper';

export default function CuadreDiario() {
  const { demoMode } = useAuth();
  const [fecha, setFecha] = useState(getLocalDateKey());
  const [paquetes, setPaquetes] = useState([]);
  const [cierres, setCierres] = useState([]);
  const [loading, setLoading] = useState(true);
  const [expandedDriver, setExpandedDriver] = useState('');
  const [error, setError] = useState('');

  const cargarCuadre = useCallback(async () => {
    if (demoMode) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError('');
    try {
      const [pkgs, crs] = await Promise.all([
        listarPaquetesPorFecha(fecha),
        listarCierresPorFecha(fecha),
      ]);
      setPaquetes(pkgs);
      setCierres(crs);
    } catch (err) {
      setError(err?.message || 'No se pudo cargar el cuadre diario.');
    } finally {
      setLoading(false);
    }
  }, [demoMode, fecha]);

  useEffect(() => {
    cargarCuadre();
  }, [cargarCuadre]);

  const resumenGlobal = useMemo(() => {
    const salidas = paquetes.length;
    const pendientesForza = paquetes.filter(
      (p) => p.estado === ESTADOS_PAQUETE.ENTREGADO_PENDIENTE_FORZA,
    ).length;
    const liquidados = paquetes.filter(
      (p) => p.estado === ESTADOS_PAQUETE.LIQUIDADO_FORZA,
    ).length;
    const devueltos = paquetes.filter(
      (p) => p.estado === ESTADOS_PAQUETE.DEVUELTO,
    ).length;
    const faltantes = paquetes.filter((p) => p.estado === ESTADOS_PAQUETE.EN_RUTA).length;

    return {
      salidas,
      entregados: pendientesForza + liquidados,
      pendientesForza,
      liquidados,
      devueltos,
      faltantes,
    };
  }, [paquetes]);

  const filasConductores = useMemo(() => {
    const map = new Map();

    for (const pkg of paquetes) {
      const id = pkg.conductorId || 'sin_conductor';
      if (!map.has(id)) {
        map.set(id, {
          id,
          nombre: pkg.conductorNombre || id,
          salidas: 0,
          entregados: 0,
          devueltos: 0,
          faltantes: 0,
          guiasFaltantes: [],
          cierre: null,
        });
      }
      const row = map.get(id);
      row.salidas += 1;
      if (
        pkg.estado === ESTADOS_PAQUETE.ENTREGADO_PENDIENTE_FORZA ||
        pkg.estado === ESTADOS_PAQUETE.LIQUIDADO_FORZA
      ) {
        row.entregados += 1;
      } else if (pkg.estado === ESTADOS_PAQUETE.DEVUELTO) {
        row.devueltos += 1;
      } else if (pkg.estado === ESTADOS_PAQUETE.EN_RUTA) {
        row.faltantes += 1;
        row.guiasFaltantes.push(pkg.guia || pkg.id);
      }
    }

    for (const cierre of cierres) {
      const id = cierre.conductorId;
      if (!map.has(id)) {
        map.set(id, {
          id,
          nombre: cierre.conductorNombre || id,
          salidas: cierre.totalSalidas || 0,
          entregados: cierre.totalEntregados || 0,
          devueltos: cierre.totalDevueltos || 0,
          faltantes: cierre.totalFaltantes || 0,
          guiasFaltantes: cierre.guiasFaltantes || [],
          cierre,
        });
      } else {
        map.get(id).cierre = cierre;
      }
    }

    return Array.from(map.values()).sort((a, b) =>
      a.nombre.localeCompare(b.nombre, 'es'),
    );
  }, [paquetes, cierres]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Cuadre Diario</h1>
          <p className="text-xs text-slate-500">
            Consolidado por conductor: Salidas = Entregados + Devueltos.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div className="relative">
            <Calendar className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="date"
              value={fecha}
              onChange={(e) => setFecha(e.target.value)}
              className="rounded-xl border border-slate-300 bg-white py-2 pl-9 pr-3 text-xs font-medium text-slate-800 outline-none focus:border-blue-600"
            />
          </div>
          <button
            type="button"
            onClick={cargarCuadre}
            disabled={loading}
            className="flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            Actualizar
          </button>
        </div>
      </div>

      {/* KPIs globales */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <p className="text-[11px] font-semibold uppercase text-slate-500">
            Total Salidas
          </p>
          <p className="mt-1 text-2xl font-bold text-slate-900">
            {resumenGlobal.salidas}
          </p>
        </div>
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4 shadow-sm">
          <p className="text-[11px] font-semibold uppercase text-emerald-700">
            Entregados
          </p>
          <p className="mt-1 text-2xl font-bold text-emerald-900">
            {resumenGlobal.entregados}
          </p>
          <p className="mt-0.5 text-[11px] text-emerald-700">
            {resumenGlobal.pendientesForza} pend. · {resumenGlobal.liquidados} liq.
          </p>
        </div>
        <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 shadow-sm">
          <p className="text-[11px] font-semibold uppercase text-amber-700">Devueltos</p>
          <p className="mt-1 text-2xl font-bold text-amber-900">
            {resumenGlobal.devueltos}
          </p>
        </div>
        <div
          className={`rounded-2xl border p-4 shadow-sm ${
            resumenGlobal.faltantes > 0
              ? 'border-red-200 bg-red-50'
              : 'border-slate-200 bg-white'
          }`}
        >
          <p
            className={`text-[11px] font-semibold uppercase ${
              resumenGlobal.faltantes > 0 ? 'text-red-700' : 'text-slate-500'
            }`}
          >
            Faltantes / En Ruta
          </p>
          <p
            className={`mt-1 text-2xl font-bold ${
              resumenGlobal.faltantes > 0 ? 'text-red-900' : 'text-slate-900'
            }`}
          >
            {resumenGlobal.faltantes}
          </p>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-semibold text-red-700">
          {error}
        </div>
      )}

      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="border-b border-slate-100 px-4 py-3">
          <h2 className="text-sm font-semibold text-slate-900">
            Detalle por conductor ({filasConductores.length})
          </h2>
        </div>

        {loading ? (
          <p className="p-8 text-center text-xs text-slate-500">Cargando cuadre...</p>
        ) : filasConductores.length === 0 ? (
          <p className="p-8 text-center text-xs text-slate-500">
            {demoMode
              ? 'Conecta Firebase en .env para consultar los cuadres diarios reales.'
              : `No hay movimientos registrados para el ${fecha}.`}
          </p>
        ) : (
          <div className="divide-y divide-slate-100">
            {filasConductores.map((row) => {
              const isExpanded = expandedDriver === row.id;
              const badge = row.cierre
                ? row.cierre.cerradoEnCero
                  ? { label: 'Cerrado en 0', cls: 'bg-emerald-50 text-emerald-700' }
                  : row.cierre.cuadrado && row.faltantes === 0
                    ? { label: 'Cuadrado', cls: 'bg-emerald-50 text-emerald-700' }
                    : { label: 'Con faltantes', cls: 'bg-red-50 text-red-700' }
                : row.faltantes === 0
                  ? { label: 'Cuadrado (sin cierre)', cls: 'bg-blue-50 text-blue-700' }
                  : { label: 'Pendiente cierre', cls: 'bg-amber-50 text-amber-800' };

              return (
                <div key={row.id} className="px-4 py-3">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <p className="text-sm font-semibold text-slate-900">{row.nombre}</p>
                      <span
                        className={`mt-1 inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ${badge.cls}`}
                      >
                        {row.faltantes === 0 ? (
                          <CheckCircle2 className="h-3 w-3" />
                        ) : (
                          <AlertTriangle className="h-3 w-3" />
                        )}
                        {badge.label}
                      </span>
                    </div>

                    <div className="flex items-center gap-4 text-center text-xs">
                      <div>
                        <p className="text-[10px] uppercase text-slate-400">Salidas</p>
                        <p className="font-bold text-slate-900">{row.salidas}</p>
                      </div>
                      <div>
                        <p className="text-[10px] uppercase text-emerald-600">Entreg.</p>
                        <p className="font-bold text-emerald-700">{row.entregados}</p>
                      </div>
                      <div>
                        <p className="text-[10px] uppercase text-amber-600">Devuel.</p>
                        <p className="font-bold text-amber-700">{row.devueltos}</p>
                      </div>
                      <div>
                        <p className="text-[10px] uppercase text-red-600">Falt.</p>
                        <p className="font-bold text-red-700">{row.faltantes}</p>
                      </div>

                      {row.guiasFaltantes.length > 0 && (
                        <button
                          type="button"
                          onClick={() => setExpandedDriver(isExpanded ? '' : row.id)}
                          className="rounded-lg border border-slate-200 p-1 text-slate-500 hover:bg-slate-50"
                          title="Ver guías faltantes"
                        >
                          {isExpanded ? (
                            <ChevronUp className="h-4 w-4" />
                          ) : (
                            <ChevronDown className="h-4 w-4" />
                          )}
                        </button>
                      )}
                    </div>
                  </div>

                  {isExpanded && row.guiasFaltantes.length > 0 && (
                    <div className="mt-3 rounded-xl border border-red-100 bg-red-50/70 p-3">
                      <p className="mb-1.5 text-[11px] font-semibold text-red-700">
                        Guías pendientes / faltantes ({row.guiasFaltantes.length}):
                      </p>
                      <div className="flex flex-wrap gap-1.5">
                        {row.guiasFaltantes.map((g) => (
                          <span
                            key={g}
                            className="rounded-md bg-white px-2 py-0.5 font-mono text-[11px] font-semibold text-red-800 shadow-xs"
                          >
                            {g}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}

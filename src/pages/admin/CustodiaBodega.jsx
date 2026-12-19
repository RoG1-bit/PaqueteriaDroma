import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Home,
  Package,
  RefreshCw,
  Search,
  Truck,
  Warehouse,
} from 'lucide-react';
import BarcodeScanner from '../../components/BarcodeScanner';
import CustodyTimelineModal from '../../components/CustodyTimelineModal';
import { useAuth } from '../../context/AuthContext';
import {
  ESTADOS_PAQUETE,
  listarPaquetesTodos,
  normalizarGuia,
  registrarIngresoBodega,
} from '../../services/paquetesService';
import { formatDateTime } from '../../utils/dateHelper';

const MOTIVOS_BODEGA = [
  'Recepción física en Bodega',
  'Cliente ausente',
  'Dirección incorrecta / incompleta',
  'Rechazado por cliente',
  'Teléfono no responde',
  'Retornado por cambio de conductor',
];

const FILTER_TABS = [
  { id: 'ACTIVOS', label: 'Activos sin entregar' },
  { id: ESTADOS_PAQUETE.EN_CUSTODIA_CONDUCTOR, label: 'En Casa / Custodia' },
  { id: ESTADOS_PAQUETE.EN_BODEGA, label: 'En Bodega' },
  { id: ESTADOS_PAQUETE.EN_RUTA, label: 'En Ruta' },
  { id: 'ENTREGADOS', label: 'Entregados / Liq.' },
  { id: 'TODOS', label: 'Todos' },
];

const ESTADO_BADGES = {
  [ESTADOS_PAQUETE.EN_RUTA]: 'border-blue-200 bg-blue-50 text-blue-700',
  [ESTADOS_PAQUETE.EN_BODEGA]: 'border-slate-300 bg-slate-100 text-slate-800',
  [ESTADOS_PAQUETE.EN_CUSTODIA_CONDUCTOR]:
    'border-purple-200 bg-purple-50 text-purple-800',
  [ESTADOS_PAQUETE.ENTREGADO_JIT]:
    'border-emerald-200 bg-emerald-50 text-emerald-700',
  [ESTADOS_PAQUETE.ENTREGADO_PENDIENTE_FORZA]:
    'border-amber-200 bg-amber-50 text-amber-800',
  [ESTADOS_PAQUETE.LIQUIDADO_FORZA]:
    'border-emerald-200 bg-emerald-50 text-emerald-700',
  [ESTADOS_PAQUETE.DEVUELTO]: 'border-rose-200 bg-rose-50 text-rose-700',
};

const ESTADO_LABELS = {
  [ESTADOS_PAQUETE.EN_RUTA]: 'En ruta',
  [ESTADOS_PAQUETE.EN_BODEGA]: 'En bodega',
  [ESTADOS_PAQUETE.EN_CUSTODIA_CONDUCTOR]: 'En casa / custodia',
  [ESTADOS_PAQUETE.ENTREGADO_JIT]: 'Entregado (JIT)',
  [ESTADOS_PAQUETE.ENTREGADO_PENDIENTE_FORZA]: 'Entregado (pend. Forza)',
  [ESTADOS_PAQUETE.LIQUIDADO_FORZA]: 'Liquidado Forza',
  [ESTADOS_PAQUETE.DEVUELTO]: 'Devuelto (Bodega)',
};

function getCustodioDisplay(pkg) {
  if (pkg.custodioActualNombre) return pkg.custodioActualNombre;
  if (
    pkg.estado === ESTADOS_PAQUETE.EN_BODEGA ||
    pkg.estado === ESTADOS_PAQUETE.DEVUELTO
  ) {
    return 'Bodega Central';
  }
  if (pkg.estado === ESTADOS_PAQUETE.EN_CUSTODIA_CONDUCTOR) {
    return `${pkg.conductorNombre || pkg.conductorId || 'Conductor'} (En casa/vehículo)`;
  }
  if (pkg.estado === ESTADOS_PAQUETE.ENTREGADO_JIT) {
    return 'Entregado (App JIT)';
  }
  if (
    pkg.estado === ESTADOS_PAQUETE.ENTREGADO_PENDIENTE_FORZA ||
    pkg.estado === ESTADOS_PAQUETE.LIQUIDADO_FORZA
  ) {
    return pkg.receptorNombre ? `Cliente: ${pkg.receptorNombre}` : 'Cliente';
  }
  return pkg.conductorNombre || pkg.conductorId || 'Sin asignar';
}

export default function CustodiaBodega() {
  const { user, profile } = useAuth();

  const [paquetes, setPaquetes] = useState([]);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState('ACTIVOS');
  const [search, setSearch] = useState('');
  const [driverFilter, setDriverFilter] = useState('TODOS');
  const [motivoBodega, setMotivoBodega] = useState(MOTIVOS_BODEGA[0]);
  const [feedback, setFeedback] = useState(null);
  const [busyGuia, setBusyGuia] = useState('');
  const [showScanner, setShowScanner] = useState(false);
  const [historyPkg, setHistoryPkg] = useState(null);

  const cargarPaquetes = useCallback(async () => {
    setLoading(true);
    try {
      const data = await listarPaquetesTodos();
      setPaquetes(data);
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err?.message || 'No se pudo cargar la torre de custodia.',
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    cargarPaquetes();
  }, [cargarPaquetes]);

  const recibirEnBodega = useCallback(
    async (rawGuia) => {
      const guiaId = normalizarGuia(rawGuia);
      if (!guiaId) return false;
      setBusyGuia(guiaId);
      setFeedback(null);

      try {
        const updated = await registrarIngresoBodega({
          guia: guiaId,
          actorId: user?.uid || 'admin',
          actorNombre: profile?.nombre || user?.email || 'Administrador',
          motivo: motivoBodega,
        });
        setPaquetes((prev) =>
          prev.map((p) => ((p.guia || p.id) === guiaId ? { ...p, ...updated } : p)),
        );
        setFeedback({
          type: 'ok',
          text: `Ingreso a Bodega registrado para ${guiaId} (${motivoBodega}). Custodia liberada del conductor.`,
        });
        return true;
      } catch (err) {
        setFeedback({
          type: 'error',
          text: err?.message || `No se pudo recibir en Bodega la guía ${guiaId}.`,
        });
        return false;
      } finally {
        setBusyGuia('');
      }
    },
    [motivoBodega, user, profile],
  );

  const stats = useMemo(() => {
    const enRuta = paquetes.filter((p) => p.estado === ESTADOS_PAQUETE.EN_RUTA).length;
    const enBodega = paquetes.filter(
      (p) =>
        p.estado === ESTADOS_PAQUETE.EN_BODEGA || p.estado === ESTADOS_PAQUETE.DEVUELTO,
    ).length;
    const enCasa = paquetes.filter(
      (p) => p.estado === ESTADOS_PAQUETE.EN_CUSTODIA_CONDUCTOR,
    ).length;
    const entregados = paquetes.filter(
      (p) =>
        p.estado === ESTADOS_PAQUETE.ENTREGADO_JIT ||
        p.estado === ESTADOS_PAQUETE.ENTREGADO_PENDIENTE_FORZA ||
        p.estado === ESTADOS_PAQUETE.LIQUIDADO_FORZA,
    ).length;
    return { enRuta, enBodega, enCasa, entregados };
  }, [paquetes]);

  const conductores = useMemo(
    () =>
      Array.from(
        new Set(paquetes.map((p) => p.conductorNombre || p.conductorId).filter(Boolean)),
      ).sort((a, b) => a.localeCompare(b, 'es')),
    [paquetes],
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();

    return paquetes.filter((p) => {
      if (tab === 'ACTIVOS') {
        const activo =
          p.estado === ESTADOS_PAQUETE.EN_RUTA ||
          p.estado === ESTADOS_PAQUETE.EN_BODEGA ||
          p.estado === ESTADOS_PAQUETE.EN_CUSTODIA_CONDUCTOR ||
          p.estado === ESTADOS_PAQUETE.DEVUELTO;
        if (!activo) return false;
      } else if (tab === 'ENTREGADOS') {
        const entregado =
          p.estado === ESTADOS_PAQUETE.ENTREGADO_JIT ||
          p.estado === ESTADOS_PAQUETE.ENTREGADO_PENDIENTE_FORZA ||
          p.estado === ESTADOS_PAQUETE.LIQUIDADO_FORZA;
        if (!entregado) return false;
      } else if (tab === ESTADOS_PAQUETE.EN_BODEGA) {
        if (
          p.estado !== ESTADOS_PAQUETE.EN_BODEGA &&
          p.estado !== ESTADOS_PAQUETE.DEVUELTO
        ) {
          return false;
        }
      } else if (tab !== 'TODOS' && p.estado !== tab) {
        return false;
      }

      const driver = p.conductorNombre || p.conductorId || '';
      if (driverFilter !== 'TODOS' && driver !== driverFilter) return false;

      if (!q) return true;
      const custodio = getCustodioDisplay(p).toLowerCase();
      return (
        (p.guia || '').toLowerCase().includes(q) ||
        driver.toLowerCase().includes(q) ||
        custodio.includes(q) ||
        (p.receptorNombre || '').toLowerCase().includes(q)
      );
    });
  }, [paquetes, tab, driverFilter, search]);

  return (
    <div className="space-y-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-lg font-bold text-slate-900">Custodia y Bodega</h1>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setShowScanner((v) => !v)}
            className={`flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-bold transition ${
              showScanner
                ? 'bg-slate-200 text-slate-800'
                : 'bg-slate-900 text-white hover:bg-slate-800'
            }`}
          >
            <Warehouse className="h-3.5 w-3.5" />
            {showScanner ? 'Ocultar escáner' : 'Recibir en Bodega'}
          </button>
          <button
            type="button"
            onClick={cargarPaquetes}
            disabled={loading}
            aria-label="Actualizar"
            className="rounded-xl border border-slate-300 bg-white p-2 text-slate-700 hover:bg-slate-50"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* 4 KPI cards compactas */}
      <div className="grid grid-cols-4 gap-2 text-center">
        <div className="rounded-xl border border-blue-200 bg-blue-50 py-2.5">
          <div className="flex items-center justify-center gap-1 text-[10px] font-semibold uppercase text-blue-700">
            <Truck className="h-3 w-3" />
            Ruta
          </div>
          <p className="text-lg font-bold text-blue-900">{stats.enRuta}</p>
        </div>
        <div className="rounded-xl border border-slate-300 bg-slate-100 py-2.5">
          <div className="flex items-center justify-center gap-1 text-[10px] font-semibold uppercase text-slate-700">
            <Warehouse className="h-3 w-3" />
            Bodega
          </div>
          <p className="text-lg font-bold text-slate-900">{stats.enBodega}</p>
        </div>
        <div className="rounded-xl border border-purple-200 bg-purple-50 py-2.5">
          <div className="flex items-center justify-center gap-1 text-[10px] font-semibold uppercase text-purple-700">
            <Home className="h-3 w-3" />
            En casa
          </div>
          <p className="text-lg font-bold text-purple-900">{stats.enCasa}</p>
        </div>
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 py-2.5">
          <div className="flex items-center justify-center gap-1 text-[10px] font-semibold uppercase text-emerald-700">
            <CheckCircle2 className="h-3 w-3" />
            Entreg.
          </div>
          <p className="text-lg font-bold text-emerald-900">{stats.entregados}</p>
        </div>
      </div>

      {/* Recepción física en Bodega (colapsable) */}
      {showScanner && (
        <section className="space-y-2.5 rounded-2xl border border-slate-200 bg-white p-3.5 shadow-sm">
          <select
            aria-label="Motivo de ingreso a Bodega"
            value={motivoBodega}
            onChange={(e) => setMotivoBodega(e.target.value)}
            className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-800 outline-none focus:border-blue-600"
          >
            {MOTIVOS_BODEGA.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>

          <BarcodeScanner
            burstMode={true}
            label="Ingreso a Bodega"
            onScan={recibirEnBodega}
          />
        </section>
      )}

      {feedback && (
        <div
          role="status"
          className={`flex items-start gap-2 rounded-xl border px-4 py-3 text-xs font-semibold ${
            feedback.type === 'ok'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
              : 'border-red-200 bg-red-50 text-red-800'
          }`}
        >
          {feedback.type === 'ok' ? (
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
          ) : (
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          )}
          <span>{feedback.text}</span>
        </div>
      )}

      {/* Filtros */}
      <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="flex flex-wrap gap-2">
          {FILTER_TABS.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`rounded-xl px-3 py-2 text-xs font-semibold transition ${
                tab === item.id
                  ? 'bg-slate-900 text-white'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        <div className="grid gap-2.5 sm:grid-cols-2">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar por guía, conductor, custodio o receptor..."
              className="w-full rounded-xl border border-slate-300 py-2 pl-9 pr-3 text-xs outline-none focus:border-blue-600"
            />
          </div>

          <select
            value={driverFilter}
            onChange={(e) => setDriverFilter(e.target.value)}
            className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-800 outline-none focus:border-blue-600"
          >
            <option value="TODOS">Todos los conductores</option>
            {conductores.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Lista de paquetes */}
      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="border-b border-slate-100 px-4 py-3">
          <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-900">
            <Package className="h-4 w-4 text-blue-600" />
            Paquetes ({filtered.length})
          </h2>
        </div>

        {loading ? (
          <p className="p-8 text-center text-xs text-slate-500">Cargando custodia...</p>
        ) : filtered.length === 0 ? (
          <p className="p-8 text-center text-xs text-slate-500">
            No hay paquetes que coincidan con el filtro actual.
          </p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {filtered.map((pkg) => {
              const guia = pkg.guia || pkg.id;
              const intentos = pkg.intentos || 1;
              const historialCount = Array.isArray(pkg.historial)
                ? pkg.historial.length
                : 0;
              const canReceiveBodega =
                pkg.estado === ESTADOS_PAQUETE.EN_RUTA ||
                pkg.estado === ESTADOS_PAQUETE.EN_CUSTODIA_CONDUCTOR;

              return (
                <li
                  key={guia}
                  onClick={() => setHistoryPkg(pkg)}
                  className="flex cursor-pointer flex-wrap items-center justify-between gap-3 px-4 py-3 transition hover:bg-slate-50"
                >
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-mono text-sm font-bold text-slate-900">
                        {guia}
                      </span>
                      <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-700">
                        {pkg.proveedor || 'TEMU'}
                      </span>
                      {intentos > 1 && (
                        <span className="rounded-full bg-indigo-50 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-700">
                          #{intentos}
                        </span>
                      )}
                      <span
                        className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                          ESTADO_BADGES[pkg.estado] ||
                          'border-slate-200 bg-slate-100 text-slate-700'
                        }`}
                      >
                        {ESTADO_LABELS[pkg.estado] || pkg.estado}
                      </span>
                    </div>

                    <p className="text-xs text-slate-700">
                      <strong>{getCustodioDisplay(pkg)}</strong>
                      <span className="text-slate-400"> · {formatDateTime(pkg.updatedAt)}</span>
                    </p>
                  </div>

                  <div className="flex items-center gap-2">
                    {canReceiveBodega && (
                      <button
                        type="button"
                        disabled={busyGuia === guia}
                        onClick={(e) => {
                          e.stopPropagation();
                          recibirEnBodega(guia);
                        }}
                        className="flex items-center gap-1 rounded-lg border border-slate-300 bg-slate-100 px-2.5 py-1.5 text-xs font-semibold text-slate-800 transition hover:bg-slate-200 disabled:opacity-50"
                      >
                        <Warehouse className="h-3.5 w-3.5" />
                        {busyGuia === guia ? '...' : 'Recibir'}
                      </button>
                    )}

                    <span
                      title="Ver historial"
                      className="flex items-center gap-1 text-[11px] font-semibold text-slate-400"
                    >
                      <Clock className="h-3.5 w-3.5" />
                      {historialCount}
                    </span>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <CustodyTimelineModal
        paquete={historyPkg}
        onClose={() => setHistoryPkg(null)}
      />
    </div>
  );
}

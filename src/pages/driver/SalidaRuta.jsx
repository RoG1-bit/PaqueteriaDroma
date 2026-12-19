import { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Home,
  RefreshCw,
  Search,
  Truck,
} from 'lucide-react';
import BarcodeScanner from '../../components/BarcodeScanner';
import CustodyTimelineModal from '../../components/CustodyTimelineModal';
import { useAuth } from '../../context/AuthContext';
import {
  ESTADOS_PAQUETE,
  listarCustodiaPendienteConductor,
  listarPaquetesConductorFecha,
  normalizarGuia,
  registrarSalidaPaquete,
} from '../../services/paquetesService';
import { getLocalDateKey } from '../../utils/dateHelper';

const PROVEEDORES = ['TEMU', 'FORZA', 'JIT'];

const ESTADO_BADGES = {
  [ESTADOS_PAQUETE.EN_RUTA]: 'bg-blue-50 text-blue-700 border-blue-200',
  [ESTADOS_PAQUETE.EN_BODEGA]: 'bg-slate-100 text-slate-800 border-slate-300',
  [ESTADOS_PAQUETE.EN_CUSTODIA_CONDUCTOR]:
    'bg-purple-50 text-purple-800 border-purple-200',
  [ESTADOS_PAQUETE.ENTREGADO_JIT]: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  [ESTADOS_PAQUETE.ENTREGADO_PENDIENTE_FORZA]:
    'bg-amber-50 text-amber-800 border-amber-200',
  [ESTADOS_PAQUETE.LIQUIDADO_FORZA]: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  [ESTADOS_PAQUETE.DEVUELTO]: 'bg-rose-50 text-rose-700 border-rose-200',
};

const ESTADO_LABELS = {
  [ESTADOS_PAQUETE.EN_RUTA]: 'En ruta',
  [ESTADOS_PAQUETE.EN_BODEGA]: 'En bodega',
  [ESTADOS_PAQUETE.EN_CUSTODIA_CONDUCTOR]: 'En casa',
  [ESTADOS_PAQUETE.ENTREGADO_JIT]: 'Entregado JIT',
  [ESTADOS_PAQUETE.ENTREGADO_PENDIENTE_FORZA]: 'Entregado',
  [ESTADOS_PAQUETE.LIQUIDADO_FORZA]: 'Liquidado',
  [ESTADOS_PAQUETE.DEVUELTO]: 'Bodega',
};

export default function SalidaRuta() {
  const { user, profile } = useAuth();
  const fechaHoy = getLocalDateKey();

  const [proveedor, setProveedor] = useState('TEMU');
  const [paquetes, setPaquetes] = useState([]);
  const [custodiaPendiente, setCustodiaPendiente] = useState([]);
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState(null);
  const [search, setSearch] = useState('');
  const [historyPkg, setHistoryPkg] = useState(null);

  const cargarPaquetes = useCallback(async () => {
    if (!user?.uid) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const [hoyData, custodiaData] = await Promise.all([
        listarPaquetesConductorFecha(user.uid, fechaHoy),
        listarCustodiaPendienteConductor(user.uid, fechaHoy),
      ]);
      setPaquetes(hoyData);
      setCustodiaPendiente(custodiaData);
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err?.message || 'No se pudieron cargar los paquetes.',
      });
    } finally {
      setLoading(false);
    }
  }, [user?.uid, fechaHoy]);

  useEffect(() => {
    cargarPaquetes();
  }, [cargarPaquetes]);

  const handleScan = useCallback(
    async (rawGuia) => {
      const guiaId = normalizarGuia(rawGuia);
      if (!guiaId) return false;

      try {
        const creado = await registrarSalidaPaquete({
          guia: guiaId,
          conductorId: user.uid,
          conductorNombre: profile?.nombre || user.email || '',
          proveedor,
          fechaOperacion: fechaHoy,
        });

        setPaquetes((prev) => [
          creado,
          ...prev.filter((p) => (p.guia || p.id) !== guiaId),
        ]);

        if (creado.reasignado) {
          setCustodiaPendiente((prev) =>
            prev.filter((p) => (p.guia || p.id) !== guiaId),
          );
          const origenLabel =
            creado.origenAnterior === 'BODEGA'
              ? 'Desde Bodega'
              : creado.origenAnterior === 'CUSTODIA'
                ? 'De tu custodia'
                : 'Día anterior';
          setFeedback({
            type: 'ok',
            text: `${origenLabel} (#${creado.intentos || 2}): ${guiaId}`,
          });
        } else {
          setFeedback({
            type: 'ok',
            text: `Agregado: ${guiaId} (${proveedor})`,
          });
        }
        return true;
      } catch (err) {
        setFeedback({
          type: 'error',
          text: err?.message || `Error con la guía ${guiaId}.`,
        });
        return false;
      }
    },
    [proveedor, fechaHoy, user, profile],
  );

  const filtered = paquetes.filter((p) => {
    const q = search.trim().toUpperCase();
    if (!q) return true;
    return (
      (p.guia || '').toUpperCase().includes(q) ||
      (p.proveedor || '').toUpperCase().includes(q)
    );
  });

  const totalEnRuta = paquetes.filter((p) => p.estado === ESTADOS_PAQUETE.EN_RUTA).length;

  return (
    <div className="space-y-3.5">
      {/* Header compacto */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <h1 className="text-lg font-bold text-slate-900">Salida</h1>
          <span className="rounded-full bg-slate-200/80 px-2.5 py-0.5 text-[11px] font-semibold text-slate-700">
            {fechaHoy}
          </span>
        </div>

        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1.5 text-[11px] font-semibold">
            <span className="rounded-full bg-blue-50 px-2.5 py-1 text-blue-700">
              {totalEnRuta} en ruta
            </span>
            <span className="rounded-full bg-white px-2.5 py-1 text-slate-700 ring-1 ring-slate-200">
              {paquetes.length} hoy
            </span>
          </div>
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

      {/* Pendientes de ayer (compacto) */}
      {custodiaPendiente.length > 0 && (
        <section className="rounded-2xl border border-purple-200 bg-purple-50 p-3">
          <div className="mb-2 flex items-center gap-1.5 text-xs font-bold text-purple-900">
            <Home className="h-3.5 w-3.5 text-purple-700" />
            Pendientes de ayer ({custodiaPendiente.length})
          </div>
          <ul className="divide-y divide-purple-100 rounded-xl bg-white ring-1 ring-purple-200/70">
            {custodiaPendiente.map((pkg) => {
              const guia = pkg.guia || pkg.id;
              return (
                <li
                  key={guia}
                  className="flex items-center justify-between gap-2 px-3 py-2"
                >
                  <button
                    type="button"
                    onClick={() => setHistoryPkg(pkg)}
                    className="min-w-0 text-left"
                  >
                    <p className="truncate font-mono text-sm font-bold text-slate-900 hover:text-blue-700">
                      {guia}
                    </p>
                    <p className="text-[11px] text-slate-500">
                      {pkg.proveedor || 'TEMU'} · {pkg.fechaOperacion}
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleScan(guia)}
                    className="flex shrink-0 items-center gap-1 rounded-lg bg-purple-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-purple-800"
                  >
                    <Truck className="h-3.5 w-3.5" />
                    Sacar hoy
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {/* Selector segmentado limpio */}
      <div className="grid grid-cols-3 gap-1.5 rounded-2xl border border-slate-200 bg-slate-100 p-1">
        {PROVEEDORES.map((item) => (
          <button
            key={item}
            type="button"
            onClick={() => setProveedor(item)}
            className={`rounded-xl py-2 text-xs font-bold transition ${
              proveedor === item
                ? 'bg-slate-900 text-white shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {item}
          </button>
        ))}
      </div>

      <BarcodeScanner
        burstMode={true}
        label={`Escáner (${proveedor})`}
        onScan={handleScan}
      />

      {feedback && (
        <div
          role="status"
          className={`flex items-center gap-2 rounded-xl border px-3.5 py-2.5 text-xs font-semibold ${
            feedback.type === 'ok'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
              : 'border-red-200 bg-red-50 text-red-800'
          }`}
        >
          {feedback.type === 'ok' ? (
            <CheckCircle2 className="h-4 w-4 shrink-0" />
          ) : (
            <AlertCircle className="h-4 w-4 shrink-0" />
          )}
          <span>{feedback.text}</span>
        </div>
      )}

      {/* Lista de paquetes cargados */}
      <section className="rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="flex items-center justify-between gap-2 border-b border-slate-100 px-3.5 py-2.5">
          <span className="text-xs font-bold text-slate-700">
            Cargados ({filtered.length})
          </span>
          <div className="relative w-44">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar..."
              className="w-full rounded-lg border border-slate-200 bg-slate-50 py-1.5 pl-8 pr-2.5 text-xs outline-none focus:border-blue-600 focus:bg-white"
            />
          </div>
        </div>

        {loading ? (
          <p className="py-6 text-center text-xs text-slate-500">Cargando...</p>
        ) : filtered.length === 0 ? (
          <p className="py-6 text-center text-xs text-slate-500">
            Sin paquetes hoy.
          </p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {filtered.map((pkg) => {
              const intentos = pkg.intentos || 1;
              return (
                <li key={pkg.id || pkg.guia}>
                  <button
                    type="button"
                    onClick={() => setHistoryPkg(pkg)}
                    className="flex w-full items-center justify-between gap-2 px-3.5 py-2.5 text-left transition hover:bg-slate-50"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="truncate font-mono text-sm font-bold text-slate-900">
                          {pkg.guia}
                        </span>
                        {intentos > 1 && (
                          <span className="rounded-full bg-indigo-50 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-700">
                            #{intentos}
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-slate-500">
                        {pkg.proveedor || 'TEMU'}
                      </p>
                    </div>

                    <div className="flex shrink-0 items-center gap-2">
                      <span
                        className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
                          ESTADO_BADGES[pkg.estado] ||
                          'border-slate-200 bg-slate-100 text-slate-700'
                        }`}
                      >
                        {ESTADO_LABELS[pkg.estado] || pkg.estado}
                      </span>
                      <Clock className="h-3.5 w-3.5 text-slate-400" />
                    </div>
                  </button>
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

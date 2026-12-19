import { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  PackageCheck,
  RefreshCw,
  Search,
} from 'lucide-react';
import BarcodeScanner from '../../components/BarcodeScanner';
import { useAuth } from '../../context/AuthContext';
import {
  ESTADOS_PAQUETE,
  listarPaquetesConductorFecha,
  normalizarGuia,
  registrarSalidaPaquete,
} from '../../services/paquetesService';
import { getLocalDateKey } from '../../utils/dateHelper';

const PROVEEDORES = ['TEMU', 'FORZA', 'JIT'];

const ESTADO_BADGES = {
  [ESTADOS_PAQUETE.EN_RUTA]: 'bg-blue-50 text-blue-700 border-blue-200',
  [ESTADOS_PAQUETE.ENTREGADO_PENDIENTE_FORZA]:
    'bg-amber-50 text-amber-800 border-amber-200',
  [ESTADOS_PAQUETE.LIQUIDADO_FORZA]: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  [ESTADOS_PAQUETE.DEVUELTO]: 'bg-rose-50 text-rose-700 border-rose-200',
};

const ESTADO_LABELS = {
  [ESTADOS_PAQUETE.EN_RUTA]: 'En ruta',
  [ESTADOS_PAQUETE.ENTREGADO_PENDIENTE_FORZA]: 'Entregado (pendiente)',
  [ESTADOS_PAQUETE.LIQUIDADO_FORZA]: 'Liquidado Forza',
  [ESTADOS_PAQUETE.DEVUELTO]: 'Devuelto',
};

export default function SalidaRuta() {
  const { user, profile, demoMode } = useAuth();
  const fechaHoy = getLocalDateKey();

  const [proveedor, setProveedor] = useState('TEMU');
  const [paquetes, setPaquetes] = useState([]);
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState(null);
  const [search, setSearch] = useState('');

  const cargarPaquetes = useCallback(async () => {
    if (demoMode || !user?.uid) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const data = await listarPaquetesConductorFecha(user.uid, fechaHoy);
      setPaquetes(data);
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err?.message || 'No se pudieron cargar los paquetes de hoy.',
      });
    } finally {
      setLoading(false);
    }
  }, [demoMode, user?.uid, fechaHoy]);

  useEffect(() => {
    cargarPaquetes();
  }, [cargarPaquetes]);

  const handleScan = useCallback(
    async (rawGuia) => {
      const guiaId = normalizarGuia(rawGuia);
      if (!guiaId) return false;

      if (demoMode) {
        if (paquetes.some((p) => p.guia === guiaId)) {
          setFeedback({
            type: 'error',
            text: `Guía duplicada: ${guiaId} ya está registrada en tu lista.`,
          });
          return false;
        }
        const nuevo = {
          id: guiaId,
          guia: guiaId,
          proveedor,
          estado: ESTADOS_PAQUETE.EN_RUTA,
          fechaOperacion: fechaHoy,
          conductorId: user?.uid || 'demo-conductor-1',
          conductorNombre: profile?.nombre || 'Conductor Demo',
        };
        setPaquetes((prev) => [nuevo, ...prev]);
        setFeedback({ type: 'ok', text: `Guía ${guiaId} agregada a ruta (demo).` });
        return true;
      }

      try {
        const creado = await registrarSalidaPaquete({
          guia: guiaId,
          conductorId: user.uid,
          conductorNombre: profile?.nombre || user.email || '',
          proveedor,
          fechaOperacion: fechaHoy,
        });
        setPaquetes((prev) => [creado, ...prev]);
        setFeedback({ type: 'ok', text: `Salida registrada: ${guiaId} (${proveedor})` });
        return true;
      } catch (err) {
        setFeedback({
          type: 'error',
          text: err?.message || `No se pudo registrar la guía ${guiaId}.`,
        });
        return false;
      }
    },
    [demoMode, paquetes, proveedor, fechaHoy, user, profile],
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
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Salida a Ruta</h1>
          <p className="text-xs text-slate-500">
            Fecha operativa: <strong>{fechaHoy}</strong> · Cada guía es única en el
            sistema.
          </p>
        </div>

        <button
          type="button"
          onClick={cargarPaquetes}
          disabled={loading}
          className="flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          Actualizar
        </button>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
            Total Salidas Hoy
          </p>
          <p className="mt-1 text-2xl font-bold text-slate-900">{paquetes.length}</p>
        </div>
        <div className="rounded-2xl border border-blue-200 bg-blue-50 p-4 shadow-sm">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-blue-700">
            Pendientes En Ruta
          </p>
          <p className="mt-1 text-2xl font-bold text-blue-900">{totalEnRuta}</p>
        </div>
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-600">
          Proveedor / Canal
        </p>
        <div className="grid grid-cols-3 gap-2">
          {PROVEEDORES.map((item) => (
            <button
              key={item}
              type="button"
              onClick={() => setProveedor(item)}
              className={`rounded-xl border py-2.5 text-xs font-bold transition ${
                proveedor === item
                  ? 'border-blue-600 bg-blue-600 text-white shadow-sm'
                  : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
              }`}
            >
              {item}
            </button>
          ))}
        </div>
      </div>

      <BarcodeScanner
        burstMode={true}
        label="Escáner de salida (modo ráfaga)"
        onScan={handleScan}
      />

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

      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-900">
            <PackageCheck className="h-4 w-4 text-blue-600" />
            Paquetes cargados ({filtered.length})
          </h2>

          <div className="relative w-full sm:w-56">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar guía..."
              className="w-full rounded-lg border border-slate-300 py-1.5 pl-8 pr-2.5 text-xs outline-none focus:border-blue-600"
            />
          </div>
        </div>

        {loading ? (
          <p className="py-6 text-center text-xs text-slate-500">Cargando paquetes...</p>
        ) : filtered.length === 0 ? (
          <p className="py-6 text-center text-xs text-slate-500">
            Aún no hay paquetes registrados hoy. Escanea la primera guía para comenzar.
          </p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {filtered.map((pkg) => (
              <li
                key={pkg.id || pkg.guia}
                className="flex flex-wrap items-center justify-between gap-2 py-2.5"
              >
                <div>
                  <p className="font-mono text-sm font-bold text-slate-900">{pkg.guia}</p>
                  <p className="text-[11px] text-slate-500">{pkg.proveedor || 'TEMU'}</p>
                </div>
                <span
                  className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
                    ESTADO_BADGES[pkg.estado] || 'border-slate-200 bg-slate-100 text-slate-700'
                  }`}
                >
                  {ESTADO_LABELS[pkg.estado] || pkg.estado}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

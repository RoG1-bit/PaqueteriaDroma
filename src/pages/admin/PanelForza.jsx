import { useCallback, useEffect, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  Image as ImageIcon,
  MapPin,
  RefreshCw,
  Search,
  X,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { triggerBrowserDownload } from '../../services/backupService';
import {
  ESTADOS_PAQUETE,
  listarPaquetesForza,
  marcarLiquidadoForza,
} from '../../services/paquetesService';
import { formatDateTime } from '../../utils/dateHelper';

const FILTER_TABS = [
  { id: ESTADOS_PAQUETE.ENTREGADO_PENDIENTE_FORZA, label: 'Pendientes Forza' },
  { id: ESTADOS_PAQUETE.LIQUIDADO_FORZA, label: 'Liquidados' },
  { id: 'TODOS', label: 'Todos' },
];

async function downloadFileOrOpen(url, filename) {
  try {
    const res = await fetch(url);
    if (!res.ok) throw new Error('HTTP error');
    const blob = await res.blob();
    triggerBrowserDownload(blob, filename);
  } catch {
    window.open(url, '_blank', 'noopener,noreferrer');
  }
}

export default function PanelForza() {
  const { user, demoMode } = useAuth();

  const [paquetes, setPaquetes] = useState([]);
  const [tab, setTab] = useState(ESTADOS_PAQUETE.ENTREGADO_PENDIENTE_FORZA);
  const [search, setSearch] = useState('');
  const [driverFilter, setDriverFilter] = useState('TODOS');
  const [loading, setLoading] = useState(true);
  const [copiedKey, setCopiedKey] = useState('');
  const [busyGuia, setBusyGuia] = useState('');
  const [lightbox, setLightbox] = useState(null);
  const [error, setError] = useState('');

  const cargarPaquetes = useCallback(async () => {
    if (demoMode) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError('');
    try {
      const estado = tab === 'TODOS' ? null : tab;
      const data = await listarPaquetesForza(estado);
      setPaquetes(data);
    } catch (err) {
      setError(err?.message || 'No se pudieron cargar las entregas Forza.');
    } finally {
      setLoading(false);
    }
  }, [demoMode, tab]);

  useEffect(() => {
    cargarPaquetes();
  }, [cargarPaquetes]);

  async function copyText(text, key) {
    try {
      await navigator.clipboard.writeText(text || '');
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(''), 1800);
    } catch {
      // Fallback silencioso
    }
  }

  async function handleDownloadMedia(pkg) {
    const guia = pkg.guia || pkg.id;
    if (pkg.fotoUrl) {
      await downloadFileOrOpen(pkg.fotoUrl, `${guia}_foto_dui.jpg`);
    }
    if (pkg.firmaUrl) {
      await downloadFileOrOpen(pkg.firmaUrl, `${guia}_firma.png`);
    }
  }

  async function handleMarcarLiquidado(pkg) {
    const guia = pkg.guia || pkg.id;
    setBusyGuia(guia);
    setError('');
    try {
      if (!demoMode) {
        await marcarLiquidadoForza({ guia, adminId: user?.uid });
      }
      setPaquetes((prev) =>
        tab === ESTADOS_PAQUETE.ENTREGADO_PENDIENTE_FORZA
          ? prev.filter((p) => (p.guia || p.id) !== guia)
          : prev.map((p) =>
              (p.guia || p.id) === guia
                ? { ...p, estado: ESTADOS_PAQUETE.LIQUIDADO_FORZA }
                : p,
            ),
      );
    } catch (err) {
      setError(err?.message || `No se pudo liquidar la guía ${guia}.`);
    } finally {
      setBusyGuia('');
    }
  }

  const conductores = Array.from(
    new Set(paquetes.map((p) => p.conductorNombre || p.conductorId).filter(Boolean)),
  ).sort((a, b) => a.localeCompare(b, 'es'));

  const filtered = paquetes.filter((p) => {
    const driver = p.conductorNombre || p.conductorId || '';
    if (driverFilter !== 'TODOS' && driver !== driverFilter) return false;
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      (p.guia || '').toLowerCase().includes(q) ||
      (p.receptorNombre || '').toLowerCase().includes(q) ||
      driver.toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Panel Admin Forza</h1>
          <p className="text-xs text-slate-500">
            Copia guía y nombre en un clic, descarga evidencia y marca paquetes
            liquidados.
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

      {/* Filtros */}
      <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="flex flex-wrap gap-2">
          {FILTER_TABS.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`rounded-xl px-3.5 py-2 text-xs font-semibold transition ${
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
              placeholder="Buscar por guía, receptor o conductor..."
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

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-semibold text-red-700">
          {error}
        </div>
      )}

      {loading ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500">
          Cargando entregas...
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500">
          {demoMode
            ? 'Sin entregas cargadas en modo vista previa. Conecta Firebase en .env para visualizar entregas reales.'
            : 'No hay paquetes en esta categoría con los filtros actuales.'}
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {filtered.map((pkg) => {
            const guia = pkg.guia || pkg.id;
            const isLiquidado = pkg.estado === ESTADOS_PAQUETE.LIQUIDADO_FORZA;
            const mapsUrl =
              pkg.gps?.mapsUrl ||
              (typeof pkg.gps?.lat === 'number' && typeof pkg.gps?.lng === 'number'
                ? `https://www.google.com/maps?q=${pkg.gps.lat},${pkg.gps.lng}`
                : '');

            return (
              <article
                key={guia}
                className="flex flex-col justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"
              >
                <div className="space-y-3">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <p className="font-mono text-base font-bold text-slate-900">{guia}</p>
                      <p className="text-[11px] text-slate-500">
                        {pkg.proveedor || 'TEMU'} · {pkg.conductorNombre || pkg.conductorId}
                      </p>
                    </div>
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                        isLiquidado
                          ? 'bg-emerald-50 text-emerald-700'
                          : 'bg-amber-50 text-amber-800'
                      }`}
                    >
                      {isLiquidado ? 'Liquidado Forza' : 'Pendiente Forza'}
                    </span>
                  </div>

                  <div className="space-y-1 text-xs text-slate-700">
                    <p>
                      <span className="font-semibold text-slate-500">Recibe:</span>{' '}
                      <strong>{pkg.receptorNombre || '—'}</strong>
                    </p>
                    <p>
                      <span className="font-semibold text-slate-500">Entrega:</span>{' '}
                      {formatDateTime(pkg.fechaEntrega || pkg.fechaEntregaISO)}
                    </p>
                    {mapsUrl && (
                      <a
                        href={mapsUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 font-semibold text-blue-600 hover:underline"
                      >
                        <MapPin className="h-3.5 w-3.5" />
                        Ver ubicación GPS <ExternalLink className="h-3 w-3" />
                      </a>
                    )}
                    {pkg.pendienteSyncMedia && (
                      <p className="text-[11px] font-semibold text-amber-700">
                        Evidencia pendiente de sincronizar desde el dispositivo del
                        conductor.
                      </p>
                    )}
                  </div>

                  {/* Miniaturas de foto + firma */}
                  <div className="grid grid-cols-2 gap-2">
                    {pkg.fotoUrl ? (
                      <button
                        type="button"
                        onClick={() =>
                          setLightbox({ url: pkg.fotoUrl, title: `${guia} · Foto + DUI` })
                        }
                        className="overflow-hidden rounded-xl border border-slate-200 bg-slate-100"
                      >
                        <img
                          src={pkg.fotoUrl}
                          alt={`Foto ${guia}`}
                          className="h-28 w-full object-cover"
                        />
                      </button>
                    ) : (
                      <div className="flex h-28 flex-col items-center justify-center rounded-xl border border-dashed border-slate-200 bg-slate-50 text-[11px] text-slate-400">
                        <ImageIcon className="mb-1 h-5 w-5" />
                        Sin foto
                      </div>
                    )}

                    {pkg.firmaUrl ? (
                      <button
                        type="button"
                        onClick={() =>
                          setLightbox({ url: pkg.firmaUrl, title: `${guia} · Firma` })
                        }
                        className="overflow-hidden rounded-xl border border-slate-200 bg-white p-1"
                      >
                        <img
                          src={pkg.firmaUrl}
                          alt={`Firma ${guia}`}
                          className="h-26 w-full object-contain"
                        />
                      </button>
                    ) : (
                      <div className="flex h-28 flex-col items-center justify-center rounded-xl border border-dashed border-slate-200 bg-slate-50 text-[11px] text-slate-400">
                        Sin firma
                      </div>
                    )}
                  </div>
                </div>

                {/* Botones de 1 clic */}
                <div className="grid grid-cols-2 gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => copyText(guia, `${guia}-guia`)}
                    className="flex items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white px-2.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    {copiedKey === `${guia}-guia` ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-emerald-600" />
                        Guía copiada
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" />
                        Copiar guía
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => copyText(pkg.receptorNombre, `${guia}-nombre`)}
                    className="flex items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white px-2.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    {copiedKey === `${guia}-nombre` ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-emerald-600" />
                        Nombre copiado
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" />
                        Copiar nombre
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    disabled={!pkg.fotoUrl && !pkg.firmaUrl}
                    onClick={() => handleDownloadMedia(pkg)}
                    className="flex items-center justify-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50 px-2.5 py-2 text-xs font-semibold text-blue-700 hover:bg-blue-100 disabled:opacity-50"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Descargar foto/firma
                  </button>

                  <button
                    type="button"
                    disabled={isLiquidado || busyGuia === guia}
                    onClick={() => handleMarcarLiquidado(pkg)}
                    className="flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-2.5 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-500"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    {isLiquidado
                      ? 'Liquidado'
                      : busyGuia === guia
                        ? 'Guardando...'
                        : 'Marcar liquidado'}
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Lightbox */}
      {lightbox && (
        <div
          role="dialog"
          aria-modal="true"
          onClick={() => setLightbox(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="max-h-[90vh] w-full max-w-2xl overflow-hidden rounded-2xl bg-white shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
              <p className="text-sm font-semibold text-slate-900">{lightbox.title}</p>
              <button
                type="button"
                onClick={() => setLightbox(null)}
                className="rounded-lg p-1 text-slate-500 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="flex max-h-[78vh] items-center justify-center bg-slate-100 p-4">
              <img
                src={lightbox.url}
                alt={lightbox.title}
                className="max-h-[72vh] w-auto rounded-lg object-contain"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

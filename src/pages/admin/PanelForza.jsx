import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  ExternalLink,
  FolderDown,
  Image as ImageIcon,
  LayoutGrid,
  MapPin,
  RefreshCw,
  Search,
  X,
  Zap,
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

function sanitizeFilenamePart(value, fallback = 'sin_nombre') {
  const clean = String(value ?? '')
    .trim()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 40);
  return clean || fallback;
}

function buildCleanPhotoFilename(pkg, index = null) {
  const guia = sanitizeFilenamePart(pkg.guia || pkg.id, 'guia');
  const receptor = sanitizeFilenamePart(pkg.receptorNombre, 'cliente');
  const prefix =
    typeof index === 'number' ? `${String(index + 1).padStart(3, '0')}_` : '';
  return `${prefix}${guia}_${receptor}.jpg`;
}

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
  const { user, profile } = useAuth();

  const [paquetes, setPaquetes] = useState([]);
  const [tab, setTab] = useState(ESTADOS_PAQUETE.ENTREGADO_PENDIENTE_FORZA);
  const [viewMode, setViewMode] = useState('rapido'); // 'rapido' | 'tarjetas'
  const [activeIndex, setActiveIndex] = useState(0);
  const [search, setSearch] = useState('');
  const [driverFilter, setDriverFilter] = useState('TODOS');
  const [loading, setLoading] = useState(true);
  const [copiedKey, setCopiedKey] = useState('');
  const [busyGuia, setBusyGuia] = useState('');
  const [exportingFolder, setExportingFolder] = useState(false);
  const [folderMsg, setFolderMsg] = useState('');
  const [lightbox, setLightbox] = useState(null);
  const [error, setError] = useState('');

  const supportsDirectoryPicker =
    typeof window !== 'undefined' && typeof window.showDirectoryPicker === 'function';

  const cargarPaquetes = useCallback(async () => {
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
  }, [tab]);

  useEffect(() => {
    cargarPaquetes();
  }, [cargarPaquetes]);

  useEffect(() => {
    setActiveIndex(0);
  }, [tab, search, driverFilter]);

  const conductores = useMemo(
    () =>
      Array.from(
        new Set(paquetes.map((p) => p.conductorNombre || p.conductorId).filter(Boolean)),
      ).sort((a, b) => a.localeCompare(b, 'es')),
    [paquetes],
  );

  const filtered = useMemo(() => {
    return paquetes.filter((p) => {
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
  }, [paquetes, driverFilter, search]);

  const clampedIndex = Math.min(activeIndex, Math.max(filtered.length - 1, 0));
  const currentPkg = filtered[clampedIndex] || null;
  const hasAnyPhoto = filtered.some((p) => Boolean(p.fotoUrl));

  async function copyText(text, key) {
    try {
      await navigator.clipboard.writeText(text || '');
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(''), 1800);
    } catch {
      // Fallback silencioso
    }
  }

  async function handleDownloadPhoto(pkg, idx = null) {
    if (!pkg.fotoUrl) return;
    await downloadFileOrOpen(pkg.fotoUrl, buildCleanPhotoFilename(pkg, idx));
  }

  async function handleDownloadSignature(pkg) {
    if (!pkg.firmaUrl) return;
    const guia = sanitizeFilenamePart(pkg.guia || pkg.id, 'guia');
    await downloadFileOrOpen(pkg.firmaUrl, `${guia}_firma.png`);
  }

  async function handleDownloadMedia(pkg) {
    await handleDownloadPhoto(pkg);
    await handleDownloadSignature(pkg);
  }

  async function handleSaveFolderPc() {
    if (!supportsDirectoryPicker || !hasAnyPhoto) return;
    setError('');
    setFolderMsg('');
    setExportingFolder(true);

    try {
      const dirHandle = await window.showDirectoryPicker({ mode: 'readwrite' });
      const itemsWithPhoto = filtered.filter((p) => Boolean(p.fotoUrl));
      let savedCount = 0;

      for (let i = 0; i < itemsWithPhoto.length; i += 1) {
        const pkg = itemsWithPhoto[i];
        const filename = buildCleanPhotoFilename(pkg, i);
        const res = await fetch(pkg.fotoUrl);
        if (!res.ok) continue;
        const blob = await res.blob();
        const fileHandle = await dirHandle.getFileHandle(filename, { create: true });
        const writable = await fileHandle.createWritable();
        await writable.write(blob);
        await writable.close();
        savedCount += 1;
      }

      setFolderMsg(
        `Se guardaron ${savedCount} foto(s) ordenadas en la carpeta seleccionada.`,
      );
    } catch (err) {
      if (err?.name !== 'AbortError') {
        setError(err?.message || 'No se pudieron guardar las fotos en la carpeta.');
      }
    } finally {
      setExportingFolder(false);
    }
  }

  async function handleMarcarLiquidado(pkg, advanceInRapid = false) {
    const guia = pkg.guia || pkg.id;
    setBusyGuia(guia);
    setError('');
    try {
      await marcarLiquidadoForza({
        guia,
        adminId: user?.uid,
        adminNombre: profile?.nombre || user?.email || 'Administrador',
      });
      if (tab === ESTADOS_PAQUETE.ENTREGADO_PENDIENTE_FORZA) {
        setPaquetes((prev) => prev.filter((p) => (p.guia || p.id) !== guia));
        setActiveIndex((idx) => Math.max(Math.min(idx, filtered.length - 2), 0));
      } else {
        setPaquetes((prev) =>
          prev.map((p) =>
            (p.guia || p.id) === guia
              ? { ...p, estado: ESTADOS_PAQUETE.LIQUIDADO_FORZA }
              : p,
          ),
        );
        if (advanceInRapid && clampedIndex < filtered.length - 1) {
          setActiveIndex((idx) => idx + 1);
        }
      }
    } catch (err) {
      setError(err?.message || `No se pudo liquidar la guía ${guia}.`);
    } finally {
      setBusyGuia('');
    }
  }

  function getMapsUrl(pkg) {
    return (
      pkg.gps?.mapsUrl ||
      (typeof pkg.gps?.lat === 'number' && typeof pkg.gps?.lng === 'number'
        ? `https://www.google.com/maps?q=${pkg.gps.lat},${pkg.gps.lng}`
        : '')
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-lg font-bold text-slate-900">Panel Forza</h1>

        <div className="flex items-center gap-2">
          {supportsDirectoryPicker && hasAnyPhoto && (
            <button
              type="button"
              disabled={exportingFolder}
              onClick={handleSaveFolderPc}
              className="flex items-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50 px-3 py-2 text-xs font-semibold text-blue-800 transition hover:bg-blue-100 disabled:opacity-60"
            >
              <FolderDown className="h-3.5 w-3.5" />
              {exportingFolder ? 'Guardando...' : 'Carpeta PC'}
            </button>
          )}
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

      {/* Filtros + Selector de vista */}
      <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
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

          <div className="inline-flex rounded-xl border border-slate-200 bg-slate-100 p-0.5">
            <button
              type="button"
              onClick={() => setViewMode('rapido')}
              className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition ${
                viewMode === 'rapido'
                  ? 'bg-white text-blue-700 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Zap className="h-3.5 w-3.5" />
              1×1
            </button>
            <button
              type="button"
              onClick={() => setViewMode('tarjetas')}
              className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition ${
                viewMode === 'tarjetas'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <LayoutGrid className="h-3.5 w-3.5" />
              Lista
            </button>
          </div>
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

      {folderMsg && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-semibold text-emerald-800">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{folderMsg}</span>
        </div>
      )}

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
          No hay paquetes en esta categoría con los filtros actuales.
        </div>
      ) : viewMode === 'rapido' && currentPkg ? (
        /* MODO RÁPIDO 1×1 */
        (() => {
          const guia = currentPkg.guia || currentPkg.id;
          const isLiquidado = currentPkg.estado === ESTADOS_PAQUETE.LIQUIDADO_FORZA;
          const mapsUrl = getMapsUrl(currentPkg);
          const progressPct = Math.round(((clampedIndex + 1) / filtered.length) * 100);

          return (
            <article className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
              {/* Barra de progreso y navegación */}
              <div className="border-b border-slate-200 bg-slate-50 px-5 py-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs font-bold text-slate-700">
                    Paquete {clampedIndex + 1} de {filtered.length}
                  </p>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={clampedIndex <= 0}
                      onClick={() => setActiveIndex((i) => Math.max(i - 1, 0))}
                      className="flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-40"
                    >
                      <ChevronLeft className="h-3.5 w-3.5" />
                      Anterior
                    </button>
                    <button
                      type="button"
                      disabled={clampedIndex >= filtered.length - 1}
                      onClick={() =>
                        setActiveIndex((i) => Math.min(i + 1, filtered.length - 1))
                      }
                      className="flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-40"
                    >
                      Siguiente
                      <ChevronRight className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
                <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-200">
                  <div
                    className="h-full bg-blue-600 transition-all duration-200"
                    style={{ width: `${progressPct}%` }}
                  />
                </div>
              </div>

              <div className="space-y-5 p-5">
                {/* Guía + Receptor con botones grandes de 1 clic */}
                <div className="grid gap-3 md:grid-cols-2">
                  <div className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3.5">
                    <div className="min-w-0">
                      <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                        Guía
                      </p>
                      <p className="truncate font-mono text-lg font-bold text-slate-900">
                        {guia}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => copyText(guia, `${guia}-rap-guia`)}
                      className="flex shrink-0 items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-2.5 text-xs font-bold text-white transition hover:bg-slate-800"
                    >
                      {copiedKey === `${guia}-rap-guia` ? (
                        <>
                          <Check className="h-3.5 w-3.5 text-emerald-400" />
                          Copiada
                        </>
                      ) : (
                        <>
                          <Copy className="h-3.5 w-3.5" />
                          Copiar guía
                        </>
                      )}
                    </button>
                  </div>

                  <div className="flex items-center justify-between gap-3 rounded-xl border border-blue-200 bg-blue-50/60 p-3.5">
                    <div className="min-w-0">
                      <p className="text-[10px] font-semibold uppercase tracking-wide text-blue-700">
                        Nombre receptor
                      </p>
                      <p className="truncate text-lg font-bold text-slate-900">
                        {currentPkg.receptorNombre || '—'}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        copyText(currentPkg.receptorNombre, `${guia}-rap-nombre`)
                      }
                      className="flex shrink-0 items-center gap-1.5 rounded-xl bg-blue-600 px-3.5 py-2.5 text-xs font-bold text-white transition hover:bg-blue-700"
                    >
                      {copiedKey === `${guia}-rap-nombre` ? (
                        <>
                          <Check className="h-3.5 w-3.5" />
                          Copiado
                        </>
                      ) : (
                        <>
                          <Copy className="h-3.5 w-3.5" />
                          Copiar nombre
                        </>
                      )}
                    </button>
                  </div>
                </div>

                {/* Metadatos */}
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <span>
                      <strong>{currentPkg.conductorNombre || currentPkg.conductorId}</strong>
                    </span>
                    <span>·</span>
                    <span>
                      {formatDateTime(currentPkg.fechaEntrega || currentPkg.fechaEntregaISO)}
                    </span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                        isLiquidado
                          ? 'bg-emerald-50 text-emerald-700'
                          : 'bg-amber-50 text-amber-800'
                      }`}
                    >
                      {isLiquidado ? 'Liquidado Forza' : 'Pendiente Forza'}
                    </span>
                  </div>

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
                </div>

                {/* Evidencia lado a lado */}
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                      Foto paquete + DUI
                    </p>
                    {currentPkg.fotoUrl ? (
                      <button
                        type="button"
                        onClick={() =>
                          setLightbox({
                            url: currentPkg.fotoUrl,
                            title: `${guia} · Foto + DUI`,
                          })
                        }
                        className="w-full overflow-hidden rounded-xl border border-slate-200 bg-slate-100"
                      >
                        <img
                          src={currentPkg.fotoUrl}
                          alt={`Foto ${guia}`}
                          className="h-52 w-full object-contain"
                        />
                      </button>
                    ) : (
                      <div className="flex h-52 flex-col items-center justify-center rounded-xl border border-dashed border-slate-200 bg-slate-50 text-xs text-slate-400">
                        <ImageIcon className="mb-1 h-6 w-6" />
                        Sin foto
                      </div>
                    )}
                  </div>

                  <div className="space-y-1.5">
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                      Firma del cliente
                    </p>
                    {currentPkg.firmaUrl ? (
                      <button
                        type="button"
                        onClick={() =>
                          setLightbox({
                            url: currentPkg.firmaUrl,
                            title: `${guia} · Firma`,
                          })
                        }
                        className="w-full overflow-hidden rounded-xl border border-slate-200 bg-white p-2"
                      >
                        <img
                          src={currentPkg.firmaUrl}
                          alt={`Firma ${guia}`}
                          className="h-48 w-full object-contain"
                        />
                      </button>
                    ) : (
                      <div className="flex h-52 flex-col items-center justify-center rounded-xl border border-dashed border-slate-200 bg-slate-50 text-xs text-slate-400">
                        Sin firma
                      </div>
                    )}
                  </div>
                </div>

                {/* Fila de acciones */}
                <div className="flex flex-wrap items-center gap-2.5 border-t border-slate-100 pt-4">
                  <button
                    type="button"
                    disabled={!currentPkg.fotoUrl}
                    onClick={() => handleDownloadPhoto(currentPkg)}
                    className="flex items-center justify-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-xs font-bold text-blue-700 transition hover:bg-blue-100 disabled:opacity-50"
                  >
                    <Download className="h-4 w-4" />
                    Descargar foto
                  </button>

                  {currentPkg.firmaUrl && (
                    <button
                      type="button"
                      onClick={() => handleDownloadSignature(currentPkg)}
                      className="flex items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 py-3 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
                    >
                      <Download className="h-4 w-4" />
                      Descargar firma
                    </button>
                  )}

                  <button
                    type="button"
                    disabled={isLiquidado || busyGuia === guia}
                    onClick={() => handleMarcarLiquidado(currentPkg, true)}
                    className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-emerald-600 px-5 py-3 text-sm font-bold text-white shadow-xs transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-500"
                  >
                    <CheckCircle2 className="h-4 w-4" />
                    {isLiquidado
                      ? 'Liquidado'
                      : busyGuia === guia
                        ? 'Guardando...'
                        : 'Liquidar →'}
                  </button>
                </div>
              </div>
            </article>
          );
        })()
      ) : (
        /* VISTA TARJETAS */
        <div className="grid gap-4 md:grid-cols-2">
          {filtered.map((pkg) => {
            const guia = pkg.guia || pkg.id;
            const isLiquidado = pkg.estado === ESTADOS_PAQUETE.LIQUIDADO_FORZA;
            const mapsUrl = getMapsUrl(pkg);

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
                        {pkg.proveedor || 'FORZA'} ·{' '}
                        {pkg.conductorNombre || pkg.conductorId}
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

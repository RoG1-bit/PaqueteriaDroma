import { useMemo, useState } from 'react';
import {
  Archive,
  FileSpreadsheet,
  Search,
  AlertTriangle,
  CheckCircle2,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import {
  buildCsvContent,
  generateWeeklyBackupZip,
  triggerBrowserDownload,
} from '../../services/backupService';
import { listarPaquetesPorRangoFechas } from '../../services/paquetesService';
import { getDaysAgoDateKey, getLocalDateKey } from '../../utils/dateHelper';

export default function Respaldo() {
  const { demoMode } = useAuth();

  const [fechaInicio, setFechaInicio] = useState(getDaysAgoDateKey(7));
  const [fechaFin, setFechaFin] = useState(getLocalDateKey());
  const [conductorFilter, setConductorFilter] = useState('TODOS');
  const [estadoFilter, setEstadoFilter] = useState('TODOS');

  const [paquetes, setPaquetes] = useState([]);
  const [consultado, setConsultado] = useState(false);
  const [loading, setLoading] = useState(false);
  const [progress, setProgress] = useState(null);
  const [resultMsg, setResultMsg] = useState(null);
  const [error, setError] = useState('');

  async function handleConsultar(e) {
    e.preventDefault();
    if (fechaInicio > fechaFin) {
      setError('La fecha de inicio no puede ser mayor que la fecha final.');
      return;
    }

    setError('');
    setResultMsg(null);

    if (demoMode) {
      setPaquetes([]);
      setConsultado(true);
      return;
    }

    setLoading(true);
    try {
      const data = await listarPaquetesPorRangoFechas(fechaInicio, fechaFin);
      setPaquetes(data);
      setConductorFilter('TODOS');
      setEstadoFilter('TODOS');
      setConsultado(true);
    } catch (err) {
      setError(err?.message || 'Error consultando el rango de fechas.');
    } finally {
      setLoading(false);
    }
  }

  const conductores = useMemo(
    () =>
      Array.from(
        new Set(paquetes.map((p) => p.conductorNombre || p.conductorId).filter(Boolean)),
      ).sort((a, b) => a.localeCompare(b, 'es')),
    [paquetes],
  );

  const filtered = useMemo(
    () =>
      paquetes.filter((p) => {
        const driver = p.conductorNombre || p.conductorId || '';
        if (conductorFilter !== 'TODOS' && driver !== conductorFilter) return false;
        if (estadoFilter !== 'TODOS' && p.estado !== estadoFilter) return false;
        return true;
      }),
    [paquetes, conductorFilter, estadoFilter],
  );

  const totalFotos = filtered.filter((p) => Boolean(p.fotoUrl)).length;
  const totalFirmas = filtered.filter((p) => Boolean(p.firmaUrl)).length;

  function handleDownloadCsv() {
    const csv = buildCsvContent(filtered);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    triggerBrowserDownload(blob, `reporte_paquetes_${fechaInicio}_a_${fechaFin}.csv`);
    setResultMsg({
      type: 'ok',
      text: `CSV generado con ${filtered.length} registro(s).`,
    });
  }

  async function handleDownloadZip() {
    setError('');
    setResultMsg(null);
    setProgress({ current: 0, total: totalFotos + totalFirmas, message: 'Preparando...' });

    try {
      const { zipBlob, totalFiles, errors } = await generateWeeklyBackupZip(filtered, {
        onProgress: (info) => setProgress(info),
      });
      triggerBrowserDownload(
        zipBlob,
        `respaldo_paquetes_${fechaInicio}_a_${fechaFin}.zip`,
      );
      setResultMsg({
        type: errors.length > 0 ? 'warn' : 'ok',
        text:
          errors.length > 0
            ? `ZIP descargado (${totalFiles - errors.length}/${totalFiles} archivos). ${errors.length} fallaron; revisa errores_descarga.txt dentro del ZIP.`
            : `ZIP semanal descargado correctamente (${filtered.length} registros y ${totalFiles} archivo(s) multimedia).`,
      });
    } catch (err) {
      setError(err?.message || 'Error generando el respaldo ZIP.');
    } finally {
      setProgress(null);
    }
  }

  const pct =
    progress && progress.total > 0
      ? Math.round((progress.current / progress.total) * 100)
      : 0;

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-bold text-slate-900">Respaldo Semanal</h1>
        <p className="text-xs text-slate-500">
          Descarga un archivo <strong>.ZIP</strong> con fotos organizadas por{' '}
          <code>fecha/conductor/</code> y un <strong>.CSV</strong> con enlace de Google
          Maps.
        </p>
      </div>

      <form
        onSubmit={handleConsultar}
        className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"
      >
        <div className="grid gap-3 sm:grid-cols-3">
          <div>
            <label
              htmlFor="fecha-inicio"
              className="mb-1 block text-xs font-semibold text-slate-600"
            >
              Desde
            </label>
            <input
              id="fecha-inicio"
              type="date"
              value={fechaInicio}
              onChange={(e) => setFechaInicio(e.target.value)}
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs outline-none focus:border-blue-600"
            />
          </div>
          <div>
            <label
              htmlFor="fecha-fin"
              className="mb-1 block text-xs font-semibold text-slate-600"
            >
              Hasta
            </label>
            <input
              id="fecha-fin"
              type="date"
              value={fechaFin}
              onChange={(e) => setFechaFin(e.target.value)}
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs outline-none focus:border-blue-600"
            />
          </div>
          <div className="flex items-end">
            <button
              type="submit"
              disabled={loading}
              className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-slate-900 py-2.5 text-xs font-semibold text-white transition hover:bg-slate-800 disabled:bg-slate-400"
            >
              <Search className="h-3.5 w-3.5" />
              {loading ? 'Consultando...' : 'Consultar rango'}
            </button>
          </div>
        </div>
      </form>

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-semibold text-red-700">
          {error}
        </div>
      )}

      {resultMsg && (
        <div
          className={`flex items-start gap-2 rounded-xl border px-4 py-3 text-xs font-semibold ${
            resultMsg.type === 'warn'
              ? 'border-amber-200 bg-amber-50 text-amber-900'
              : 'border-emerald-200 bg-emerald-50 text-emerald-800'
          }`}
        >
          {resultMsg.type === 'warn' ? (
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          ) : (
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
          )}
          <span>{resultMsg.text}</span>
        </div>
      )}

      {consultado && (
        <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="grid gap-3 sm:grid-cols-2">
            <select
              value={conductorFilter}
              onChange={(e) => setConductorFilter(e.target.value)}
              className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs outline-none focus:border-blue-600"
            >
              <option value="TODOS">Todos los conductores</option>
              {conductores.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
            <select
              value={estadoFilter}
              onChange={(e) => setEstadoFilter(e.target.value)}
              className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs outline-none focus:border-blue-600"
            >
              <option value="TODOS">Todos los estados</option>
              <option value="EN_RUTA">En ruta</option>
              <option value="ENTREGADO_PENDIENTE_FORZA">Entregado pendiente</option>
              <option value="LIQUIDADO_FORZA">Liquidado Forza</option>
              <option value="DEVUELTO">Devuelto</option>
            </select>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div className="rounded-xl bg-slate-50 p-3 text-center">
              <p className="text-[11px] font-semibold uppercase text-slate-500">
                Paquetes
              </p>
              <p className="mt-0.5 text-xl font-bold text-slate-900">{filtered.length}</p>
            </div>
            <div className="rounded-xl bg-blue-50 p-3 text-center">
              <p className="text-[11px] font-semibold uppercase text-blue-700">Fotos</p>
              <p className="mt-0.5 text-xl font-bold text-blue-900">{totalFotos}</p>
            </div>
            <div className="rounded-xl bg-emerald-50 p-3 text-center">
              <p className="text-[11px] font-semibold uppercase text-emerald-700">
                Firmas
              </p>
              <p className="mt-0.5 text-xl font-bold text-emerald-900">{totalFirmas}</p>
            </div>
          </div>

          {progress && (
            <div className="space-y-1.5">
              <div className="flex justify-between text-xs font-medium text-slate-700">
                <span>{progress.message}</span>
                <span>{pct}%</span>
              </div>
              <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-200">
                <div
                  className="h-full bg-blue-600 transition-all duration-200"
                  style={{ width: `${pct}%` }}
                />
              </div>
            </div>
          )}

          <div className="grid gap-2.5 sm:grid-cols-2">
            <button
              type="button"
              disabled={filtered.length === 0 || Boolean(progress)}
              onClick={handleDownloadZip}
              className="flex items-center justify-center gap-2 rounded-xl bg-blue-600 py-3 text-sm font-bold text-white shadow-sm transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:bg-slate-300"
            >
              <Archive className="h-4 w-4" />
              Descargar Respaldo Semanal (.ZIP)
            </button>

            <button
              type="button"
              disabled={filtered.length === 0 || Boolean(progress)}
              onClick={handleDownloadCsv}
              className="flex items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white py-3 text-sm font-semibold text-slate-800 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <FileSpreadsheet className="h-4 w-4" />
              Descargar solo .CSV
            </button>
          </div>

          {filtered.length === 0 && (
            <p className="text-center text-xs text-slate-500">
              {demoMode
                ? 'Conecta Firebase en .env para generar respaldos reales desde Firestore y Storage.'
                : 'No hay registros en el rango seleccionado.'}
            </p>
          )}
        </section>
      )}
    </div>
  );
}

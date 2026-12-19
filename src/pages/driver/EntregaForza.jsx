import { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  Camera,
  CheckCircle2,
  ExternalLink,
  MapPin,
  RefreshCw,
  Send,
  User,
} from 'lucide-react';
import BarcodeScanner from '../../components/BarcodeScanner';
import SignaturePad from '../../components/SignaturePad';
import { useAuth } from '../../context/AuthContext';
import {
  ESTADOS_PAQUETE,
  listarPaquetesConductorFecha,
  normalizarGuia,
  obtenerPaquete,
  registrarEntregaForza,
} from '../../services/paquetesService';
import { getLocalDateKey } from '../../utils/dateHelper';
import { captureGpsSnapshot } from '../../utils/gpsHelper';
import { blobToDataUrl, compressDeliveryPhoto } from '../../utils/imageCompressor';

function formatKb(bytes) {
  if (!bytes) return '0 KB';
  return `${(bytes / 1024).toFixed(0)} KB`;
}

export default function EntregaForza() {
  const { user, profile, demoMode } = useAuth();
  const fechaHoy = getLocalDateKey();

  const [enRuta, setEnRuta] = useState([]);
  const [selectedGuia, setSelectedGuia] = useState('');
  const [receptorNombre, setReceptorNombre] = useState('');
  const [firmaBlob, setFirmaBlob] = useState(null);
  const [firmaResetKey, setFirmaResetKey] = useState(0);

  const [fotoBlob, setFotoBlob] = useState(null);
  const [fotoPreview, setFotoPreview] = useState('');
  const [fotoStats, setFotoStats] = useState(null);
  const [compressing, setCompressing] = useState(false);

  const [gps, setGps] = useState(null);
  const [gpsLoading, setGpsLoading] = useState(false);
  const [gpsError, setGpsError] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState(null);

  const cargarPendientes = useCallback(async () => {
    if (demoMode || !user?.uid) return;
    try {
      const data = await listarPaquetesConductorFecha(user.uid, fechaHoy);
      setEnRuta(data.filter((p) => p.estado === ESTADOS_PAQUETE.EN_RUTA));
    } catch {
      // Silencioso en caso de modo offline inicial
    }
  }, [demoMode, user?.uid, fechaHoy]);

  useEffect(() => {
    cargarPendientes();
  }, [cargarPendientes]);

  const capturarUbicacion = useCallback(async () => {
    setGpsLoading(true);
    setGpsError('');
    try {
      const snapshot = await captureGpsSnapshot();
      setGps(snapshot);
    } catch (err) {
      setGpsError(err?.message || 'No se pudo capturar la ubicación GPS.');
    } finally {
      setGpsLoading(false);
    }
  }, []);

  const seleccionarGuia = useCallback(
    async (rawGuia) => {
      const guiaId = normalizarGuia(rawGuia);
      if (!guiaId) return false;
      setFeedback(null);

      if (!demoMode) {
        try {
          const pkg = await obtenerPaquete(guiaId);
          if (pkg && pkg.estado === ESTADOS_PAQUETE.LIQUIDADO_FORZA) {
            setFeedback({
              type: 'error',
              text: `La guía ${guiaId} ya está liquidada en Forza.`,
            });
            return false;
          }
        } catch {
          // Permitir continuar en modo offline si aún no está en caché
        }
      }

      setSelectedGuia(guiaId);
      capturarUbicacion();
      return true;
    },
    [demoMode, capturarUbicacion],
  );

  async function handlePhotoChange(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    setCompressing(true);
    setFeedback(null);
    try {
      const compressed = await compressDeliveryPhoto(file);
      const preview = await blobToDataUrl(compressed);
      setFotoBlob(compressed);
      setFotoPreview(preview);
      setFotoStats({
        original: file.size,
        compressed: compressed.size,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err?.message || 'Error al comprimir la fotografía.',
      });
    } finally {
      setCompressing(false);
      e.target.value = '';
    }
  }

  function resetForm() {
    setSelectedGuia('');
    setReceptorNombre('');
    setFirmaBlob(null);
    setFirmaResetKey((k) => k + 1);
    setFotoBlob(null);
    setFotoPreview('');
    setFotoStats(null);
    setGps(null);
    setGpsError('');
  }

  const canSubmit =
    Boolean(selectedGuia) &&
    Boolean(receptorNombre.trim()) &&
    Boolean(firmaBlob) &&
    Boolean(fotoBlob) &&
    Boolean(gps) &&
    !submitting &&
    !compressing;

  async function handleSubmit(e) {
    e.preventDefault();
    if (!canSubmit) return;
    setSubmitting(true);
    setFeedback(null);

    if (demoMode) {
      setFeedback({
        type: 'ok',
        text: `Entrega Forza simulada para ${selectedGuia} (${receptorNombre.trim()}). Foto comprimida a ${formatKb(fotoStats?.compressed)}.`,
      });
      resetForm();
      setSubmitting(false);
      return;
    }

    try {
      const result = await registrarEntregaForza({
        guia: selectedGuia,
        conductorId: user.uid,
        conductorNombre: profile?.nombre || user.email || '',
        fechaOperacion: fechaHoy,
        receptorNombre: receptorNombre.trim(),
        fotoBlob,
        firmaBlob,
        gps,
      });

      setFeedback({
        type: 'ok',
        text: result.offlineQueued
          ? `Entrega ${selectedGuia} guardada sin señal. La foto y firma se subirán automáticamente al recuperar internet.`
          : `Entrega ${selectedGuia} registrada y enviada para liquidación Forza.`,
      });
      resetForm();
      cargarPendientes();
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err?.message || 'No se pudo registrar la entrega.',
      });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-bold text-slate-900">Entrega Forza</h1>
        <p className="text-xs text-slate-500">
          Requisitos obligatorios: receptor, firma táctil, foto paquete + DUI comprimida
          y GPS automático.
        </p>
      </div>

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

      {!selectedGuia && (
        <>
          <BarcodeScanner
            burstMode={false}
            label="Escanear guía a entregar"
            onScan={seleccionarGuia}
          />

          {enRuta.length > 0 && (
            <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <h2 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-600">
                Seleccionar de mis paquetes en ruta ({enRuta.length})
              </h2>
              <div className="grid gap-2 sm:grid-cols-2">
                {enRuta.map((pkg) => (
                  <button
                    key={pkg.id}
                    type="button"
                    onClick={() => seleccionarGuia(pkg.guia)}
                    className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-left transition hover:border-blue-400 hover:bg-blue-50"
                  >
                    <span className="font-mono text-sm font-bold text-slate-900">
                      {pkg.guia}
                    </span>
                    <span className="text-[11px] font-semibold text-blue-700">
                      {pkg.proveedor || 'TEMU'}
                    </span>
                  </button>
                ))}
              </div>
            </section>
          )}
        </>
      )}

      {selectedGuia && (
        <form
          onSubmit={handleSubmit}
          className="space-y-5 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                Guía seleccionada
              </p>
              <p className="font-mono text-lg font-bold text-slate-900">{selectedGuia}</p>
            </div>
            <button
              type="button"
              onClick={resetForm}
              className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              Cambiar guía
            </button>
          </div>

          {/* 1. Nombre de quien recibe */}
          <div>
            <label
              htmlFor="receptor-nombre"
              className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-600"
            >
              <User className="h-3.5 w-3.5 text-blue-600" />
              Nombre de quien recibe *
            </label>
            <input
              id="receptor-nombre"
              type="text"
              required
              value={receptorNombre}
              onChange={(e) => setReceptorNombre(e.target.value)}
              placeholder="Ej. María Elena López"
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/20"
            />
          </div>

          {/* 2. Firma en canvas */}
          <SignaturePad
            resetSignal={firmaResetKey}
            onChange={(blob) => setFirmaBlob(blob)}
          />

          {/* 3. Foto paquete + DUI comprimida */}
          <div className="space-y-2">
            <span className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-600">
              <Camera className="h-3.5 w-3.5 text-blue-600" />
              Foto paquete + DUI (máx 1080px, ~150KB) *
            </span>

            <label className="flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-slate-300 bg-slate-50 px-4 py-5 text-center transition hover:border-blue-400 hover:bg-blue-50/40">
              <input
                type="file"
                accept="image/*"
                capture="environment"
                onChange={handlePhotoChange}
                className="hidden"
              />
              {compressing ? (
                <p className="text-xs font-semibold text-blue-700">
                  Comprimiendo fotografía...
                </p>
              ) : fotoPreview ? (
                <div className="space-y-2">
                  <img
                    src={fotoPreview}
                    alt="Vista previa evidencia paquete y DUI"
                    className="mx-auto max-h-48 rounded-lg border border-slate-200 object-contain"
                  />
                  <p className="text-[11px] font-semibold text-emerald-700">
                    Comprimida: {formatKb(fotoStats?.original)} →{' '}
                    {formatKb(fotoStats?.compressed)} (toca para reemplazar)
                  </p>
                </div>
              ) : (
                <>
                  <Camera className="mb-1.5 h-7 w-7 text-slate-400" />
                  <p className="text-xs font-semibold text-slate-700">
                    Tomar foto del paquete y DUI
                  </p>
                  <p className="text-[11px] text-slate-500">
                    Se comprime automáticamente a JPEG 70%
                  </p>
                </>
              )}
            </label>
          </div>

          {/* 4. Snapshot GPS automático */}
          <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3.5">
            <div className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-600">
                <MapPin className="h-3.5 w-3.5 text-blue-600" />
                Coordenadas GPS *
              </span>
              <button
                type="button"
                onClick={capturarUbicacion}
                disabled={gpsLoading}
                className="flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-100"
              >
                <RefreshCw className={`h-3 w-3 ${gpsLoading ? 'animate-spin' : ''}`} />
                {gps ? 'Actualizar GPS' : 'Capturar GPS'}
              </button>
            </div>

            {gpsLoading && (
              <p className="text-xs text-slate-600">Obteniendo ubicación precisa...</p>
            )}
            {gpsError && <p className="text-xs font-medium text-red-700">{gpsError}</p>}
            {gps && !gpsLoading && (
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-700">
                <span>
                  <strong>{gps.lat.toFixed(6)}, {gps.lng.toFixed(6)}</strong>{' '}
                  <span className="text-slate-500">
                    (±{Math.round(gps.accuracy || 0)} m)
                  </span>
                </span>
                <a
                  href={gps.mapsUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 font-semibold text-blue-600 hover:underline"
                >
                  Ver en Maps <ExternalLink className="h-3 w-3" />
                </a>
              </div>
            )}
          </div>

          <button
            type="submit"
            disabled={!canSubmit}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-blue-600 py-3.5 text-sm font-bold text-white shadow-sm transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:bg-slate-300"
          >
            <Send className="h-4 w-4" />
            {submitting ? 'Registrando entrega...' : 'Confirmar Entrega Forza'}
          </button>
        </form>
      )}
    </div>
  );
}

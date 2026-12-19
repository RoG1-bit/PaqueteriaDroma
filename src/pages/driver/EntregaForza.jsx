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
import { buildGoogleMapsUrl, captureGpsSnapshot } from '../../utils/gpsHelper';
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
  const [firmaTrazos, setFirmaTrazos] = useState(null);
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
    if (!user?.uid) return;
    try {
      const data = await listarPaquetesConductorFecha(user.uid, fechaHoy);
      setEnRuta(
        data.filter(
          (p) => p.estado === ESTADOS_PAQUETE.EN_RUTA && p.proveedor === 'FORZA',
        ),
      );
    } catch {
      // Silencioso en caso de modo offline inicial
    }
  }, [user?.uid, fechaHoy]);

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
      setGpsError(err?.message || 'No se pudo capturar el GPS.');
    } finally {
      setGpsLoading(false);
    }
  }, []);

  const seleccionarGuia = useCallback(
    async (rawGuia) => {
      const guiaId = normalizarGuia(rawGuia);
      if (!guiaId) return false;
      setFeedback(null);

      try {
        const pkg = await obtenerPaquete(guiaId);
        if (pkg && pkg.estado === ESTADOS_PAQUETE.LIQUIDADO_FORZA) {
          setFeedback({
            type: 'error',
            text: `${guiaId} ya está liquidada en Forza.`,
          });
          return false;
        }
        if (pkg && pkg.estado === ESTADOS_PAQUETE.ENTREGADO_JIT) {
          setFeedback({
            type: 'error',
            text: `${guiaId} ya fue entregada en JIT.`,
          });
          return false;
        }
        if (pkg && pkg.proveedor && pkg.proveedor !== 'FORZA') {
          setFeedback({
            type: 'error',
            text: `${guiaId} es ${pkg.proveedor}. Confírmala en Cierre.`,
          });
          return false;
        }
      } catch {
        // Permitir continuar en modo offline
      }

      setSelectedGuia(guiaId);
      capturarUbicacion();
      return true;
    },
    [capturarUbicacion],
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
        text: err?.message || 'Error al comprimir la foto.',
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
    setFirmaTrazos(null);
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

    try {
      const result = await registrarEntregaForza({
        guia: selectedGuia,
        conductorId: user.uid,
        conductorNombre: profile?.nombre || user.email || '',
        fechaOperacion: fechaHoy,
        receptorNombre: receptorNombre.trim(),
        fotoBlob,
        firmaBlob,
        firmaTrazos,
        gps,
      });

      setFeedback({
        type: 'ok',
        text: result.offlineQueued
          ? `${selectedGuia} guardada sin señal. Se subirá al reconectar.`
          : `Entrega ${selectedGuia} registrada.`,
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
    <div className="space-y-3.5">
      <div className="flex items-center gap-2">
        <h1 className="text-lg font-bold text-slate-900">Entrega Forza</h1>
        <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-semibold text-amber-800">
          Solo FORZA
        </span>
      </div>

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

      {!selectedGuia && (
        <>
          {enRuta.length > 0 && (
            <section className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-sm">
              <p className="mb-2 text-xs font-bold text-slate-600">
                En ruta ({enRuta.length})
              </p>
              <div className="flex flex-wrap gap-2">
                {enRuta.map((pkg) => (
                  <button
                    key={pkg.id}
                    type="button"
                    onClick={() => seleccionarGuia(pkg.guia)}
                    className="rounded-xl border border-blue-200 bg-blue-50 px-3.5 py-2 font-mono text-xs font-bold text-blue-900 transition hover:bg-blue-100 active:scale-[0.98]"
                  >
                    {pkg.guia}
                  </button>
                ))}
              </div>
            </section>
          )}

          <BarcodeScanner
            burstMode={false}
            label="Escanear guía Forza"
            onScan={seleccionarGuia}
          />
        </>
      )}

      {selectedGuia && (
        <form
          onSubmit={handleSubmit}
          className="space-y-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"
        >
          <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-3">
            <p className="font-mono text-base font-bold text-slate-900">{selectedGuia}</p>
            <button
              type="button"
              onClick={resetForm}
              className="rounded-lg border border-slate-300 px-3 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              Cambiar
            </button>
          </div>

          {/* 1. Receptor */}
          <div>
            <label
              htmlFor="receptor-nombre"
              className="mb-1 flex items-center gap-1.5 text-xs font-semibold text-slate-700"
            >
              <User className="h-3.5 w-3.5 text-blue-600" />
              Receptor
            </label>
            <input
              id="receptor-nombre"
              type="text"
              required
              value={receptorNombre}
              onChange={(e) => setReceptorNombre(e.target.value)}
              placeholder="Nombre completo"
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/20"
            />
          </div>

          {/* 2. Firma */}
          <SignaturePad
            resetSignal={firmaResetKey}
            onChange={(blob, strokes) => {
              setFirmaBlob(blob);
              setFirmaTrazos(strokes && strokes.length > 0 ? strokes : null);
            }}
          />

          {/* 3. Foto + DUI */}
          <div className="space-y-1.5">
            <span className="flex items-center gap-1.5 text-xs font-semibold text-slate-700">
              <Camera className="h-3.5 w-3.5 text-blue-600" />
              Foto paquete + DUI
            </span>

            <label className="flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-slate-300 bg-slate-50 px-4 py-4 text-center transition hover:border-blue-400 hover:bg-blue-50/40">
              <input
                type="file"
                accept="image/*"
                capture="environment"
                onChange={handlePhotoChange}
                className="hidden"
              />
              {compressing ? (
                <p className="text-xs font-semibold text-blue-700">Comprimiendo...</p>
              ) : fotoPreview ? (
                <div className="space-y-1.5">
                  <img
                    src={fotoPreview}
                    alt="Evidencia paquete y DUI"
                    className="mx-auto max-h-44 rounded-lg border border-slate-200 object-contain"
                  />
                  <p className="text-[11px] font-semibold text-emerald-700">
                    {formatKb(fotoStats?.compressed)} · Toca para cambiar
                  </p>
                </div>
              ) : (
                <div className="flex items-center gap-2 py-1 text-xs font-semibold text-slate-700">
                  <Camera className="h-5 w-5 text-blue-600" />
                  Tomar foto
                </div>
              )}
            </label>
          </div>

          {/* 4. GPS */}
          <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3">
            <div className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-1.5 text-xs font-semibold text-slate-700">
                <MapPin className="h-3.5 w-3.5 text-blue-600" />
                GPS
              </span>
              <div className="flex items-center gap-1.5">
                {demoMode && (
                  <button
                    type="button"
                    onClick={() => {
                      const lat = 13.69294;
                      const lng = -89.21819;
                      setGpsError('');
                      setGps({
                        lat,
                        lng,
                        accuracy: 12,
                        timestamp: Date.now(),
                        mapsUrl: buildGoogleMapsUrl(lat, lng),
                      });
                    }}
                    className="rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1 text-[11px] font-semibold text-amber-900 hover:bg-amber-100"
                  >
                    GPS Demo
                  </button>
                )}
                <button
                  type="button"
                  onClick={capturarUbicacion}
                  disabled={gpsLoading}
                  aria-label="Actualizar GPS"
                  className="flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100"
                >
                  <RefreshCw className={`h-3 w-3 ${gpsLoading ? 'animate-spin' : ''}`} />
                  {gps ? 'Reubicar' : 'Capturar'}
                </button>
              </div>
            </div>

            {gpsLoading && (
              <p className="text-[11px] text-slate-500">Obteniendo ubicación...</p>
            )}
            {gpsError && <p className="text-[11px] font-medium text-red-700">{gpsError}</p>}
            {gps && !gpsLoading && (
              <div className="flex items-center justify-between gap-2 text-[11px] text-slate-700">
                <span>
                  <strong>
                    {gps.lat.toFixed(5)}, {gps.lng.toFixed(5)}
                  </strong>{' '}
                  <span className="text-slate-500">±{Math.round(gps.accuracy || 0)}m</span>
                </span>
                <a
                  href={gps.mapsUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 font-semibold text-blue-600 hover:underline"
                >
                  Maps <ExternalLink className="h-3 w-3" />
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
            {submitting ? 'Guardando...' : 'Confirmar entrega'}
          </button>
        </form>
      )}
    </div>
  );
}

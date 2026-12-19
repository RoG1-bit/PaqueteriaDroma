import { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  ClipboardCheck,
  RefreshCw,
  Undo2,
} from 'lucide-react';
import BarcodeScanner from '../../components/BarcodeScanner';
import { useAuth } from '../../context/AuthContext';
import {
  ESTADOS_PAQUETE,
  guardarCierreRuta,
  listarPaquetesConductorFecha,
  normalizarGuia,
  obtenerCierreRuta,
  registrarDevolucion,
} from '../../services/paquetesService';
import { getLocalDateKey } from '../../utils/dateHelper';

const MOTIVOS = [
  'Cliente ausente',
  'Dirección incorrecta / incompleta',
  'Rechazado por cliente',
  'Teléfono no responde',
  'Otro',
];

export default function CierreRuta() {
  const { user, profile, demoMode } = useAuth();
  const fechaHoy = getLocalDateKey();

  const [paquetes, setPaquetes] = useState([]);
  const [cierrePrevio, setCierrePrevio] = useState(null);
  const [motivo, setMotivo] = useState(MOTIVOS[0]);
  const [observaciones, setObservaciones] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState(null);

  const cargarDatos = useCallback(async () => {
    if (demoMode || !user?.uid) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const [pkgs, cierre] = await Promise.all([
        listarPaquetesConductorFecha(user.uid, fechaHoy),
        obtenerCierreRuta(fechaHoy, user.uid),
      ]);
      setPaquetes(pkgs);
      setCierrePrevio(cierre);
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err?.message || 'Error cargando datos de cierre.',
      });
    } finally {
      setLoading(false);
    }
  }, [demoMode, user?.uid, fechaHoy]);

  useEffect(() => {
    cargarDatos();
  }, [cargarDatos]);

  const totalSalidas = paquetes.length;
  const totalEntregados = paquetes.filter(
    (p) =>
      p.estado === ESTADOS_PAQUETE.ENTREGADO_PENDIENTE_FORZA ||
      p.estado === ESTADOS_PAQUETE.LIQUIDADO_FORZA,
  ).length;
  const totalDevueltos = paquetes.filter(
    (p) => p.estado === ESTADOS_PAQUETE.DEVUELTO,
  ).length;
  const paquetesFaltantes = paquetes.filter(
    (p) => p.estado === ESTADOS_PAQUETE.EN_RUTA,
  );
  const totalFaltantes = totalSalidas - (totalEntregados + totalDevueltos);
  const cuadrado = totalFaltantes === 0;

  const marcarDevuelto = useCallback(
    async (rawGuia) => {
      const guiaId = normalizarGuia(rawGuia);
      if (!guiaId) return false;

      if (demoMode) {
        const exists = paquetes.find((p) => p.guia === guiaId);
        if (!exists) {
          setFeedback({ type: 'error', text: `Guía ${guiaId} no encontrada en salidas.` });
          return false;
        }
        setPaquetes((prev) =>
          prev.map((p) =>
            p.guia === guiaId
              ? { ...p, estado: ESTADOS_PAQUETE.DEVUELTO, motivoDevolucion: motivo }
              : p,
          ),
        );
        setFeedback({ type: 'ok', text: `Devolución registrada (demo): ${guiaId}` });
        return true;
      }

      try {
        await registrarDevolucion({ guia: guiaId, conductorId: user.uid, motivo });
        setPaquetes((prev) =>
          prev.map((p) =>
            p.guia === guiaId
              ? { ...p, estado: ESTADOS_PAQUETE.DEVUELTO, motivoDevolucion: motivo }
              : p,
          ),
        );
        setFeedback({
          type: 'ok',
          text: `Paquete ${guiaId} marcado como DEVUELTO (${motivo}).`,
        });
        return true;
      } catch (err) {
        setFeedback({
          type: 'error',
          text: err?.message || `No se pudo devolver la guía ${guiaId}.`,
        });
        return false;
      }
    },
    [demoMode, paquetes, motivo, user?.uid],
  );

  async function confirmarCierre(enCero = false) {
    if (!enCero && totalFaltantes > 0 && !observaciones.trim()) {
      setFeedback({
        type: 'error',
        text: 'Hay paquetes faltantes sin entregar ni devolver. Agrega una observación antes de cerrar.',
      });
      return;
    }

    setSaving(true);
    setFeedback(null);

    const guiasFaltantes = paquetesFaltantes.map((p) => p.guia);

    if (demoMode) {
      setCierrePrevio({
        fechaOperacion: fechaHoy,
        totalSalidas,
        totalEntregados,
        totalDevueltos,
        totalFaltantes,
        guiasFaltantes,
        cerradoEnCero: enCero,
        cuadrado,
      });
      setFeedback({
        type: 'ok',
        text: enCero
          ? 'Ruta cerrada en 0 (demo).'
          : 'Cierre de ruta registrado (demo).',
      });
      setSaving(false);
      return;
    }

    try {
      const saved = await guardarCierreRuta({
        fechaOperacion: fechaHoy,
        conductorId: user.uid,
        conductorNombre: profile?.nombre || user.email || '',
        totalSalidas,
        totalEntregados,
        totalDevueltos,
        totalFaltantes,
        guiasFaltantes,
        cerradoEnCero: enCero,
        observaciones,
      });
      setCierrePrevio(saved);
      setFeedback({
        type: 'ok',
        text: enCero
          ? 'Ruta cerrada en 0 correctamente.'
          : cuadrado
            ? 'Cierre de ruta cuadrado y registrado.'
            : `Cierre registrado con ${totalFaltantes} faltante(s) reportado(s).`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err?.message || 'No se pudo guardar el cierre de ruta.',
      });
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Cierre de Ruta</h1>
          <p className="text-xs text-slate-500">
            Cuadre operativo: <strong>Salidas = Entregados + Devueltos</strong> ({fechaHoy})
          </p>
        </div>

        <button
          type="button"
          onClick={cargarDatos}
          disabled={loading}
          className="flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          Actualizar
        </button>
      </div>

      {/* Cuadre numérico */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <p className="text-[11px] font-semibold uppercase text-slate-500">Salidas</p>
          <p className="mt-1 text-2xl font-bold text-slate-900">{totalSalidas}</p>
        </div>
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4 shadow-sm">
          <p className="text-[11px] font-semibold uppercase text-emerald-700">
            Entregados
          </p>
          <p className="mt-1 text-2xl font-bold text-emerald-900">{totalEntregados}</p>
        </div>
        <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 shadow-sm">
          <p className="text-[11px] font-semibold uppercase text-amber-700">Devueltos</p>
          <p className="mt-1 text-2xl font-bold text-amber-900">{totalDevueltos}</p>
        </div>
        <div
          className={`rounded-2xl border p-4 shadow-sm ${
            totalFaltantes > 0
              ? 'border-red-200 bg-red-50'
              : 'border-emerald-200 bg-emerald-50'
          }`}
        >
          <p
            className={`text-[11px] font-semibold uppercase ${
              totalFaltantes > 0 ? 'text-red-700' : 'text-emerald-700'
            }`}
          >
            Faltantes
          </p>
          <p
            className={`mt-1 text-2xl font-bold ${
              totalFaltantes > 0 ? 'text-red-900' : 'text-emerald-900'
            }`}
          >
            {totalFaltantes}
          </p>
        </div>
      </div>

      {cierrePrevio && (
        <div
          className={`flex items-center gap-2 rounded-xl border px-4 py-3 text-xs font-semibold ${
            cierrePrevio.cuadrado
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
              : 'border-amber-200 bg-amber-50 text-amber-900'
          }`}
        >
          <ClipboardCheck className="h-4 w-4 shrink-0" />
          <span>
            Cierre registrado:{' '}
            {cierrePrevio.cerradoEnCero
              ? 'Cerrado en 0'
              : cierrePrevio.cuadrado
                ? 'Cuadrado sin faltantes'
                : `Con ${cierrePrevio.totalFaltantes} faltante(s)`}
            .
          </span>
        </div>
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

      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <label
          htmlFor="motivo-devolucion"
          className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-600"
        >
          Motivo de devolución para escaneo
        </label>
        <select
          id="motivo-devolucion"
          value={motivo}
          onChange={(e) => setMotivo(e.target.value)}
          className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 outline-none focus:border-blue-600"
        >
          {MOTIVOS.map((m) => (
            <option key={m} value={m}>
              {m}
            </option>
          ))}
        </select>
      </div>

      <BarcodeScanner
        burstMode={true}
        label="Escanear paquetes devueltos"
        onScan={marcarDevuelto}
      />

      {paquetesFaltantes.length > 0 && (
        <section className="rounded-2xl border border-red-200 bg-white p-4 shadow-sm">
          <h2 className="mb-2 flex items-center gap-2 text-sm font-semibold text-red-700">
            <AlertTriangle className="h-4 w-4" />
            Pendientes / Faltantes en ruta ({paquetesFaltantes.length})
          </h2>
          <ul className="divide-y divide-slate-100">
            {paquetesFaltantes.map((pkg) => (
              <li
                key={pkg.id || pkg.guia}
                className="flex flex-wrap items-center justify-between gap-2 py-2.5"
              >
                <div>
                  <p className="font-mono text-sm font-bold text-slate-900">{pkg.guia}</p>
                  <p className="text-[11px] text-slate-500">{pkg.proveedor || 'TEMU'}</p>
                </div>
                <button
                  type="button"
                  onClick={() => marcarDevuelto(pkg.guia)}
                  className="flex items-center gap-1 rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1.5 text-xs font-semibold text-amber-800 hover:bg-amber-100"
                >
                  <Undo2 className="h-3.5 w-3.5" />
                  Marcar devuelto
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <div>
          <label
            htmlFor="obs-cierre"
            className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-600"
          >
            Observaciones de cierre {totalFaltantes > 0 ? '(obligatorio con faltantes)' : '(opcional)'}
          </label>
          <textarea
            id="obs-cierre"
            rows={2}
            value={observaciones}
            onChange={(e) => setObservaciones(e.target.value)}
            placeholder="Notas de novedades, paquetes en bodega o incidencias..."
            className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900 outline-none focus:border-blue-600"
          />
        </div>

        <div className="grid gap-2.5 sm:grid-cols-2">
          <button
            type="button"
            disabled={saving || totalDevueltos > 0 || totalFaltantes > 0}
            onClick={() => confirmarCierre(true)}
            className="rounded-xl border border-emerald-600 bg-emerald-50 py-3 text-sm font-bold text-emerald-800 transition hover:bg-emerald-100 disabled:cursor-not-allowed disabled:border-slate-200 disabled:bg-slate-100 disabled:text-slate-400"
          >
            Cerrar en 0
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => confirmarCierre(false)}
            className="rounded-xl bg-slate-900 py-3 text-sm font-bold text-white transition hover:bg-slate-800 disabled:bg-slate-300"
          >
            {saving ? 'Guardando...' : 'Confirmar Cierre de Ruta'}
          </button>
        </div>

        {(totalDevueltos > 0 || totalFaltantes > 0) && (
          <p className="text-[11px] text-slate-500">
            El botón <strong>Cerrar en 0</strong> se habilita cuando tienes 0 devueltos y
            0 faltantes.
          </p>
        )}
      </section>
    </div>
  );
}

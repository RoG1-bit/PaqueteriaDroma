import { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Home,
  RefreshCw,
  Warehouse,
} from 'lucide-react';
import BarcodeScanner from '../../components/BarcodeScanner';
import CustodyTimelineModal from '../../components/CustodyTimelineModal';
import { useAuth } from '../../context/AuthContext';
import {
  ESTADOS_PAQUETE,
  guardarCierreRuta,
  listarPaquetesConductorFecha,
  marcarEntregadosJitEnBloque,
  normalizarGuia,
  obtenerCierreRuta,
  registrarCustodiaConductor,
  registrarIngresoBodega,
} from '../../services/paquetesService';
import { getLocalDateKey } from '../../utils/dateHelper';

const MOTIVOS = [
  'Cliente ausente',
  'Dirección incorrecta',
  'Rechazado por cliente',
  'No responde',
  'Entrega mañana',
  'Otro',
];

export default function CierreRuta() {
  const { user, profile } = useAuth();
  const fechaHoy = getLocalDateKey();

  const [paquetes, setPaquetes] = useState([]);
  const [cierrePrevio, setCierrePrevio] = useState(null);
  const [modoEscaneo, setModoEscaneo] = useState('BODEGA'); // 'BODEGA' | 'CUSTODIA'
  const [motivo, setMotivo] = useState(MOTIVOS[0]);
  const [observaciones, setObservaciones] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [confirmingJit, setConfirmingJit] = useState(false);
  const [feedback, setFeedback] = useState(null);
  const [historyPkg, setHistoryPkg] = useState(null);

  const cargarDatos = useCallback(async () => {
    if (!user?.uid) {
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
        text: err?.message || 'Error cargando cierre.',
      });
    } finally {
      setLoading(false);
    }
  }, [user?.uid, fechaHoy]);

  useEffect(() => {
    cargarDatos();
  }, [cargarDatos]);

  const totalSalidas = paquetes.length;
  const totalEntregados = paquetes.filter(
    (p) =>
      p.estado === ESTADOS_PAQUETE.ENTREGADO_JIT ||
      p.estado === ESTADOS_PAQUETE.ENTREGADO_PENDIENTE_FORZA ||
      p.estado === ESTADOS_PAQUETE.LIQUIDADO_FORZA,
  ).length;
  const totalEnBodega = paquetes.filter(
    (p) =>
      p.estado === ESTADOS_PAQUETE.EN_BODEGA || p.estado === ESTADOS_PAQUETE.DEVUELTO,
  ).length;
  const paquetesEnCustodia = paquetes.filter(
    (p) => p.estado === ESTADOS_PAQUETE.EN_CUSTODIA_CONDUCTOR,
  );
  const totalEnCustodia = paquetesEnCustodia.length;
  const paquetesFaltantes = paquetes.filter(
    (p) => p.estado === ESTADOS_PAQUETE.EN_RUTA,
  );
  const pendientesJit = paquetesFaltantes.filter((p) => p.proveedor !== 'FORZA');
  const totalFaltantes = paquetesFaltantes.length;
  const canCerrarEnCero =
    totalEnBodega === 0 && totalEnCustodia === 0 && totalFaltantes === 0;
  const cuadrado =
    totalFaltantes === 0 &&
    totalSalidas === totalEntregados + totalEnBodega + totalEnCustodia;

  const moverABodega = useCallback(
    async (rawGuia) => {
      const guiaId = normalizarGuia(rawGuia);
      if (!guiaId) return false;

      try {
        const updated = await registrarIngresoBodega({
          guia: guiaId,
          actorId: user.uid,
          actorNombre: profile?.nombre || user.email || '',
          motivo,
        });
        setPaquetes((prev) =>
          prev.map((p) => (p.guia === guiaId ? { ...p, ...updated } : p)),
        );
        setFeedback({ type: 'ok', text: `${guiaId} → Bodega` });
        return true;
      } catch (err) {
        setFeedback({
          type: 'error',
          text: err?.message || `Error con ${guiaId}.`,
        });
        return false;
      }
    },
    [motivo, user, profile],
  );

  const moverACustodia = useCallback(
    async (rawGuia) => {
      const guiaId = normalizarGuia(rawGuia);
      if (!guiaId) return false;

      try {
        const updated = await registrarCustodiaConductor({
          guia: guiaId,
          conductorId: user.uid,
          conductorNombre: profile?.nombre || user.email || '',
          motivo,
        });
        setPaquetes((prev) =>
          prev.map((p) => (p.guia === guiaId ? { ...p, ...updated } : p)),
        );
        setFeedback({ type: 'ok', text: `${guiaId} → En mi casa` });
        return true;
      } catch (err) {
        setFeedback({
          type: 'error',
          text: err?.message || `Error con ${guiaId}.`,
        });
        return false;
      }
    },
    [motivo, user, profile],
  );

  const confirmarJit = useCallback(
    async (guias) => {
      if (!guias?.length) return;
      setConfirmingJit(true);
      setFeedback(null);
      try {
        const res = await marcarEntregadosJitEnBloque({
          guias,
          conductorId: user.uid,
          conductorNombre: profile?.nombre || user.email || '',
        });
        const updatedMap = new Map(
          (res.updated || []).map((item) => [item.guia || item.id, item]),
        );
        setPaquetes((prev) =>
          prev.map((p) =>
            updatedMap.has(p.guia || p.id)
              ? { ...p, ...updatedMap.get(p.guia || p.id) }
              : p,
          ),
        );
        setFeedback({
          type: 'ok',
          text: `${res.count} entrega(s) JIT confirmada(s).`,
        });
      } catch (err) {
        setFeedback({
          type: 'error',
          text: err?.message || 'Error confirmando entregas JIT.',
        });
      } finally {
        setConfirmingJit(false);
      }
    },
    [user, profile],
  );

  const handleScan = useCallback(
    (rawGuia) =>
      modoEscaneo === 'BODEGA' ? moverABodega(rawGuia) : moverACustodia(rawGuia),
    [modoEscaneo, moverABodega, moverACustodia],
  );

  async function confirmarCierre(enCero = false) {
    if (!enCero && totalFaltantes > 0 && !observaciones.trim()) {
      setFeedback({
        type: 'error',
        text: 'Agrega una nota por los faltantes antes de cerrar.',
      });
      return;
    }

    setSaving(true);
    setFeedback(null);

    try {
      const saved = await guardarCierreRuta({
        fechaOperacion: fechaHoy,
        conductorId: user.uid,
        conductorNombre: profile?.nombre || user.email || '',
        totalSalidas,
        totalEntregados,
        totalDevueltos: totalEnBodega,
        totalEnBodega,
        totalEnCustodia,
        totalFaltantes,
        guiasFaltantes: paquetesFaltantes.map((p) => p.guia),
        guiasEnCustodia: paquetesEnCustodia.map((p) => p.guia),
        cerradoEnCero: enCero,
        observaciones,
      });
      setCierrePrevio(saved);
      setFeedback({
        type: 'ok',
        text: enCero ? 'Ruta cerrada en 0.' : 'Cierre guardado.',
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err?.message || 'No se pudo guardar el cierre.',
      });
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-3.5">
      {/* Header compacto */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <h1 className="text-lg font-bold text-slate-900">Cierre</h1>
          <span className="rounded-full bg-slate-200/80 px-2.5 py-0.5 text-[11px] font-semibold text-slate-700">
            {fechaHoy}
          </span>
          {totalFaltantes > 0 && (
            <span className="rounded-full bg-red-100 px-2.5 py-0.5 text-[11px] font-bold text-red-700">
              {totalFaltantes} pend.
            </span>
          )}
        </div>

        <button
          type="button"
          onClick={cargarDatos}
          disabled={loading}
          aria-label="Actualizar"
          className="rounded-xl border border-slate-300 bg-white p-2 text-slate-700 hover:bg-slate-50"
        >
          <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
        </button>
      </div>

      {/* Resumen compacto 4 columnas */}
      <div className="grid grid-cols-4 gap-2 text-center">
        <div className="rounded-xl border border-slate-200 bg-white py-2.5 shadow-xs">
          <p className="text-[10px] font-semibold uppercase text-slate-500">Salidas</p>
          <p className="text-lg font-bold text-slate-900">{totalSalidas}</p>
        </div>
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 py-2.5">
          <p className="text-[10px] font-semibold uppercase text-emerald-700">Entreg.</p>
          <p className="text-lg font-bold text-emerald-900">{totalEntregados}</p>
        </div>
        <div className="rounded-xl border border-slate-300 bg-slate-100 py-2.5">
          <p className="text-[10px] font-semibold uppercase text-slate-700">Bodega</p>
          <p className="text-lg font-bold text-slate-900">{totalEnBodega}</p>
        </div>
        <div className="rounded-xl border border-purple-200 bg-purple-50 py-2.5">
          <p className="text-[10px] font-semibold uppercase text-purple-700">En casa</p>
          <p className="text-lg font-bold text-purple-900">{totalEnCustodia}</p>
        </div>
      </div>

      {cierrePrevio && (
        <div
          className={`flex items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-semibold ${
            cierrePrevio.cuadrado
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
              : 'border-amber-200 bg-amber-50 text-amber-900'
          }`}
        >
          <ClipboardCheck className="h-4 w-4 shrink-0" />
          <span>
            {cierrePrevio.cerradoEnCero
              ? 'Cerrado en 0'
              : cierrePrevio.cuadrado
                ? 'Cuadrado'
                : `${cierrePrevio.totalFaltantes} faltante(s)`}
          </span>
        </div>
      )}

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

      {/* Pendientes */}
      {paquetesFaltantes.length > 0 && (
        <section className="rounded-2xl border border-red-200 bg-white p-3.5 shadow-sm">
          <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
            <h2 className="flex items-center gap-1.5 text-xs font-bold text-red-700">
              <AlertTriangle className="h-4 w-4" />
              Pendientes ({paquetesFaltantes.length})
            </h2>

            {pendientesJit.length > 0 && (
              <button
                type="button"
                disabled={confirmingJit}
                onClick={() => confirmarJit(pendientesJit.map((p) => p.guia))}
                className="flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-2 text-xs font-bold text-white shadow-xs transition hover:bg-emerald-700 disabled:bg-slate-300"
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                {confirmingJit
                  ? 'Confirmando...'
                  : `Confirmar ${pendientesJit.length} entrega${pendientesJit.length === 1 ? '' : 's'} JIT`}
              </button>
            )}
          </div>

          <ul className="divide-y divide-slate-100">
            {paquetesFaltantes.map((pkg) => {
              const isJitOrTemu = pkg.proveedor !== 'FORZA';
              return (
                <li
                  key={pkg.id || pkg.guia}
                  className="flex flex-wrap items-center justify-between gap-2 py-2.5"
                >
                  <button
                    type="button"
                    onClick={() => setHistoryPkg(pkg)}
                    className="flex items-center gap-1.5 text-left"
                  >
                    <div>
                      <p className="font-mono text-sm font-bold text-slate-900">
                        {pkg.guia}
                      </p>
                      <p className="text-[11px] text-slate-500">
                        {pkg.proveedor || 'TEMU'}
                      </p>
                    </div>
                    <Clock className="h-3 w-3 text-slate-300" />
                  </button>

                  <div className="flex items-center gap-1.5">
                    {isJitOrTemu && (
                      <button
                        type="button"
                        disabled={confirmingJit}
                        onClick={() => confirmarJit([pkg.guia])}
                        className="rounded-lg border border-emerald-300 bg-emerald-50 px-2.5 py-1.5 text-xs font-bold text-emerald-800 hover:bg-emerald-100 disabled:opacity-60"
                      >
                        JIT
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => moverABodega(pkg.guia)}
                      className="rounded-lg border border-slate-300 bg-slate-100 px-2.5 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-200"
                    >
                      Bodega
                    </button>
                    <button
                      type="button"
                      onClick={() => moverACustodia(pkg.guia)}
                      className="rounded-lg border border-purple-300 bg-purple-50 px-2.5 py-1.5 text-xs font-semibold text-purple-800 hover:bg-purple-100"
                    >
                      Casa
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {/* Switch simple + motivo + escáner */}
      <div className="space-y-2.5">
        <div className="grid grid-cols-2 gap-1.5 rounded-2xl border border-slate-200 bg-slate-100 p-1">
          <button
            type="button"
            onClick={() => setModoEscaneo('BODEGA')}
            className={`flex items-center justify-center gap-1.5 rounded-xl py-2.5 text-xs font-bold transition ${
              modoEscaneo === 'BODEGA'
                ? 'bg-slate-900 text-white shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Warehouse className="h-4 w-4" />
            A Bodega
          </button>

          <button
            type="button"
            onClick={() => setModoEscaneo('CUSTODIA')}
            className={`flex items-center justify-center gap-1.5 rounded-xl py-2.5 text-xs font-bold transition ${
              modoEscaneo === 'CUSTODIA'
                ? 'bg-purple-700 text-white shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Home className="h-4 w-4" />
            En mi casa
          </button>
        </div>

        <select
          id="motivo-devolucion"
          aria-label="Motivo"
          value={motivo}
          onChange={(e) => setMotivo(e.target.value)}
          className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-xs font-medium text-slate-900 outline-none focus:border-blue-600"
        >
          {MOTIVOS.map((m) => (
            <option key={m} value={m}>
              {m}
            </option>
          ))}
        </select>

        <BarcodeScanner
          burstMode={true}
          label={modoEscaneo === 'BODEGA' ? 'A Bodega' : 'En mi casa'}
          onScan={handleScan}
        />
      </div>

      {/* En mi casa */}
      {paquetesEnCustodia.length > 0 && (
        <section className="rounded-2xl border border-purple-200 bg-white p-3.5 shadow-sm">
          <h2 className="mb-2 flex items-center gap-1.5 text-xs font-bold text-purple-900">
            <Home className="h-4 w-4 text-purple-700" />
            En mi casa ({paquetesEnCustodia.length})
          </h2>
          <ul className="divide-y divide-slate-100">
            {paquetesEnCustodia.map((pkg) => (
              <li
                key={pkg.id || pkg.guia}
                className="flex items-center justify-between gap-2 py-2"
              >
                <button
                  type="button"
                  onClick={() => setHistoryPkg(pkg)}
                  className="text-left"
                >
                  <p className="font-mono text-sm font-bold text-slate-900">{pkg.guia}</p>
                  <p className="text-[11px] text-slate-500">
                    {pkg.motivoCustodia || pkg.proveedor || 'TEMU'}
                  </p>
                </button>
                <button
                  type="button"
                  onClick={() => moverABodega(pkg.guia)}
                  className="rounded-lg border border-slate-300 bg-slate-100 px-2.5 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-200"
                >
                  A Bodega
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* Footer con un solo botón primario inteligente */}
      <section className="space-y-2.5 rounded-2xl border border-slate-200 bg-white p-3.5 shadow-sm">
        <input
          type="text"
          value={observaciones}
          onChange={(e) => setObservaciones(e.target.value)}
          placeholder={
            totalFaltantes > 0
              ? 'Nota por faltantes (obligatorio)...'
              : 'Nota opcional...'
          }
          className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm text-slate-900 outline-none focus:border-blue-600"
        />

        <button
          type="button"
          disabled={saving}
          onClick={() => confirmarCierre(canCerrarEnCero)}
          className={`w-full rounded-xl py-3.5 text-sm font-bold text-white shadow-sm transition disabled:bg-slate-300 ${
            canCerrarEnCero
              ? 'bg-emerald-600 hover:bg-emerald-700'
              : 'bg-slate-900 hover:bg-slate-800'
          }`}
        >
          {saving
            ? 'Guardando...'
            : canCerrarEnCero
              ? 'Cerrar en 0'
              : 'Confirmar cierre'}
        </button>
      </section>

      <CustodyTimelineModal
        paquete={historyPkg}
        onClose={() => setHistoryPkg(null)}
      />
    </div>
  );
}

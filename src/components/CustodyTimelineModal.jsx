import {
  CheckCircle2,
  Clock,
  Home,
  Package,
  RefreshCw,
  ShieldCheck,
  Truck,
  Warehouse,
  X,
} from 'lucide-react';
import { ACCIONES_HISTORIAL, ESTADOS_PAQUETE } from '../config/firebase';
import { formatDateTime } from '../utils/dateHelper';

const ESTADO_META = {
  [ESTADOS_PAQUETE.EN_RUTA]: {
    label: 'En ruta',
    badge: 'border-blue-200 bg-blue-50 text-blue-700',
  },
  [ESTADOS_PAQUETE.EN_BODEGA]: {
    label: 'En bodega',
    badge: 'border-slate-300 bg-slate-100 text-slate-800',
  },
  [ESTADOS_PAQUETE.EN_CUSTODIA_CONDUCTOR]: {
    label: 'En casa / custodia',
    badge: 'border-purple-200 bg-purple-50 text-purple-800',
  },
  [ESTADOS_PAQUETE.ENTREGADO_JIT]: {
    label: 'Entregado (JIT)',
    badge: 'border-emerald-200 bg-emerald-50 text-emerald-700',
  },
  [ESTADOS_PAQUETE.ENTREGADO_PENDIENTE_FORZA]: {
    label: 'Entregado (pend. Forza)',
    badge: 'border-amber-200 bg-amber-50 text-amber-800',
  },
  [ESTADOS_PAQUETE.LIQUIDADO_FORZA]: {
    label: 'Liquidado Forza',
    badge: 'border-emerald-200 bg-emerald-50 text-emerald-700',
  },
  [ESTADOS_PAQUETE.DEVUELTO]: {
    label: 'Devuelto (Bodega)',
    badge: 'border-rose-200 bg-rose-50 text-rose-700',
  },
};

const ACCION_META = {
  [ACCIONES_HISTORIAL.SALIDA_RUTA]: {
    label: 'Salida a ruta',
    dot: 'bg-blue-600 text-white',
    pill: 'bg-blue-50 text-blue-700 border-blue-200',
    icon: Truck,
  },
  [ACCIONES_HISTORIAL.REASIGNADO_RUTA]: {
    label: 'Reasignado a ruta',
    dot: 'bg-indigo-600 text-white',
    pill: 'bg-indigo-50 text-indigo-700 border-indigo-200',
    icon: RefreshCw,
  },
  [ACCIONES_HISTORIAL.INGRESO_BODEGA]: {
    label: 'Ingreso a bodega',
    dot: 'bg-slate-700 text-white',
    pill: 'bg-slate-100 text-slate-800 border-slate-300',
    icon: Warehouse,
  },
  [ACCIONES_HISTORIAL.RETENIDO_CONDUCTOR]: {
    label: 'Retenido en casa / vehículo',
    dot: 'bg-purple-600 text-white',
    pill: 'bg-purple-50 text-purple-800 border-purple-200',
    icon: Home,
  },
  [ACCIONES_HISTORIAL.ENTREGADO_JIT]: {
    label: 'Entregado en app JIT',
    dot: 'bg-emerald-600 text-white',
    pill: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    icon: CheckCircle2,
  },
  [ACCIONES_HISTORIAL.ENTREGADO_FORZA]: {
    label: 'Entregado al cliente',
    dot: 'bg-amber-500 text-white',
    pill: 'bg-amber-50 text-amber-800 border-amber-200',
    icon: CheckCircle2,
  },
  [ACCIONES_HISTORIAL.LIQUIDADO_FORZA]: {
    label: 'Liquidado en Forza',
    dot: 'bg-emerald-600 text-white',
    pill: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    icon: ShieldCheck,
  },
};

function deriveCustodio(paquete) {
  if (paquete?.custodioActualNombre) return paquete.custodioActualNombre;
  if (
    paquete?.estado === ESTADOS_PAQUETE.EN_BODEGA ||
    paquete?.estado === ESTADOS_PAQUETE.DEVUELTO
  ) {
    return 'Bodega Central';
  }
  if (paquete?.estado === ESTADOS_PAQUETE.ENTREGADO_JIT) {
    return 'Entregado (App JIT)';
  }
  if (
    paquete?.estado === ESTADOS_PAQUETE.ENTREGADO_PENDIENTE_FORZA ||
    paquete?.estado === ESTADOS_PAQUETE.LIQUIDADO_FORZA
  ) {
    return paquete?.receptorNombre ? `Cliente: ${paquete.receptorNombre}` : 'Cliente';
  }
  if (paquete?.estado === ESTADOS_PAQUETE.EN_CUSTODIA_CONDUCTOR) {
    return `${paquete?.conductorNombre || paquete?.conductorId || 'Conductor'} (En casa/vehículo)`;
  }
  return paquete?.conductorNombre || paquete?.conductorId || 'Sin asignar';
}

export default function CustodyTimelineModal({ paquete, onClose }) {
  if (!paquete) return null;

  const estadoMeta = ESTADO_META[paquete.estado] || {
    label: paquete.estado || 'Desconocido',
    badge: 'border-slate-200 bg-slate-100 text-slate-700',
  };
  const historial = Array.isArray(paquete.historial) ? [...paquete.historial].reverse() : [];
  const custodioActual = deriveCustodio(paquete);
  const intentos = paquete.intentos || 1;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Historial de custodia ${paquete.guia || paquete.id}`}
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[88vh] w-full max-w-lg flex-col overflow-hidden rounded-2xl bg-white shadow-2xl"
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-slate-200 bg-slate-900 px-5 py-4 text-white">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <Package className="h-4 w-4 text-blue-400" />
              <h2 className="truncate font-mono text-base font-bold">
                {paquete.guia || paquete.id}
              </h2>
              <span className="rounded-full bg-white/15 px-2 py-0.5 text-[10px] font-semibold">
                {paquete.proveedor || 'TEMU'}
              </span>
              {intentos > 1 && (
                <span className="rounded-full bg-indigo-500/40 px-2 py-0.5 text-[10px] font-semibold text-indigo-100">
                  Intento #{intentos}
                </span>
              )}
            </div>
            <p className="mt-1 text-xs text-slate-300">
              Cadena de custodia e historial de movimientos
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar historial"
            className="rounded-lg p-1 text-slate-300 transition hover:bg-slate-800 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Estado & Custodio actual */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-5 py-3">
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
              Custodio actual
            </p>
            <p className="text-sm font-bold text-slate-900">{custodioActual}</p>
          </div>
          <span
            className={`rounded-full border px-2.5 py-1 text-[11px] font-semibold ${estadoMeta.badge}`}
          >
            {estadoMeta.label}
          </span>
        </div>

        {/* Timeline */}
        <div className="flex-1 overflow-y-auto px-5 py-4">
          {historial.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-6 text-center text-xs text-slate-500">
              <Clock className="mx-auto mb-2 h-6 w-6 text-slate-400" />
              Este paquete no tiene movimientos registrados en la bitácora (registro
              anterior a la cadena de custodia).
            </div>
          ) : (
            <ol className="relative space-y-4 border-l-2 border-slate-200 pl-5">
              {historial.map((ev, index) => {
                const meta = ACCION_META[ev.accion] || {
                  label: ev.accion || 'Movimiento',
                  dot: 'bg-slate-500 text-white',
                  pill: 'bg-slate-100 text-slate-700 border-slate-200',
                  icon: Clock,
                };
                const Icon = meta.icon;
                const isLatest = index === 0;

                return (
                  <li key={`${ev.fecha || index}-${ev.accion}-${index}`} className="relative">
                    <span
                      className={`absolute -left-[29px] top-0.5 flex h-6 w-6 items-center justify-center rounded-full ring-4 ring-white ${meta.dot}`}
                    >
                      <Icon className="h-3.5 w-3.5" />
                    </span>

                    <div
                      className={`rounded-xl border p-3 ${
                        isLatest
                          ? 'border-blue-200 bg-blue-50/40'
                          : 'border-slate-200 bg-white'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span
                          className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold ${meta.pill}`}
                        >
                          {meta.label}
                        </span>
                        <span className="text-[11px] font-medium text-slate-500">
                          {formatDateTime(ev.fecha)}
                        </span>
                      </div>

                      <p className="mt-2 text-xs text-slate-800">
                        <span className="font-semibold text-slate-500">Responsable:</span>{' '}
                        <strong>{ev.actorNombre || ev.actorId || 'Sistema'}</strong>
                        {ev.conductorNombre &&
                          ev.conductorNombre !== ev.actorNombre && (
                            <span className="text-slate-600">
                              {' '}
                              · Conductor: {ev.conductorNombre}
                            </span>
                          )}
                      </p>

                      {ev.motivo && (
                        <p className="mt-1 text-xs text-slate-600">
                          <span className="font-semibold text-slate-500">Detalle:</span>{' '}
                          {ev.motivo}
                        </p>
                      )}
                    </div>
                  </li>
                );
              })}
            </ol>
          )}
        </div>

        {/* Footer */}
        <div className="flex justify-end border-t border-slate-200 bg-white px-5 py-3">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white transition hover:bg-slate-800"
          >
            Cerrar
          </button>
        </div>
      </div>
    </div>
  );
}

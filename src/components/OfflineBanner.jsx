import { useCallback, useEffect, useState } from 'react';
import { RefreshCw, WifiOff } from 'lucide-react';
import { isFirebaseConfigured } from '../config/firebase';
import { countPendingUploads } from '../services/offlineService';
import { sincronizarColaEntregas } from '../services/paquetesService';

export default function OfflineBanner() {
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true,
  );
  const [pendingCount, setPendingCount] = useState(0);
  const [syncing, setSyncing] = useState(false);

  const refreshCount = useCallback(async () => {
    try {
      const count = await countPendingUploads();
      setPendingCount(count);
    } catch {
      // Ignorar si IndexedDB no está disponible en modo privado estricto
    }
  }, []);

  const runSync = useCallback(async () => {
    if (!isFirebaseConfigured || !navigator.onLine || syncing) return;
    setSyncing(true);
    try {
      await sincronizarColaEntregas();
    } finally {
      setSyncing(false);
      await refreshCount();
    }
  }, [syncing, refreshCount]);

  useEffect(() => {
    refreshCount();

    const handleOnline = () => {
      setIsOnline(true);
      runSync();
    };
    const handleOffline = () => setIsOnline(false);
    const handleQueueUpdated = () => refreshCount();

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    window.addEventListener('offline-queue-updated', handleQueueUpdated);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('offline-queue-updated', handleQueueUpdated);
    };
  }, [refreshCount, runSync]);

  if (!isOnline) {
    return (
      <div
        role="status"
        aria-live="polite"
        className="flex flex-wrap items-center justify-center gap-2 bg-amber-500 px-4 py-2 text-xs font-semibold text-slate-950"
      >
        <WifiOff className="h-4 w-4 shrink-0" />
        <span>
          Sin conexión a internet. Los datos y fotos se guardarán localmente
          {pendingCount > 0 ? ` (${pendingCount} en cola).` : '.'}
        </span>
      </div>
    );
  }

  if (pendingCount > 0) {
    return (
      <div
        role="status"
        aria-live="polite"
        className="flex flex-wrap items-center justify-center gap-3 bg-blue-600 px-4 py-2 text-xs font-medium text-white"
      >
        <RefreshCw className={`h-4 w-4 shrink-0 ${syncing ? 'animate-spin' : ''}`} />
        <span>
          {syncing
            ? `Sincronizando evidencia pendiente (${pendingCount})...`
            : `${pendingCount} entrega(s) pendiente(s) de subir fotos/firma.`}
        </span>
        {!syncing && isFirebaseConfigured && (
          <button
            type="button"
            onClick={runSync}
            className="rounded-md bg-white/20 px-2.5 py-1 text-[11px] font-semibold hover:bg-white/30"
          >
            Sincronizar ahora
          </button>
        )}
      </div>
    );
  }

  return null;
}

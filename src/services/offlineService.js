import Dexie from 'dexie';

export const offlineDb = new Dexie('ControlPaquetesOfflineDB');

offlineDb.version(1).stores({
  colaSubidas: '++id, guia, tipo, estado, createdAt',
});

let activeSyncPromise = null;

function notifyQueueUpdated() {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('offline-queue-updated'));
  }
}

/**
 * Encola un elemento genérico pendiente de subir cuando vuelva la señal.
 */
export async function enqueuePendingUpload(item) {
  const id = await offlineDb.colaSubidas.add({
    ...item,
    estado: 'PENDIENTE',
    createdAt: Date.now(),
  });
  notifyQueueUpdated();
  return id;
}

/**
 * Encola evidencia multimedia (foto + DUI y firma) de una entrega Forza para subirla al recuperar señal.
 */
export async function enqueueDeliveryMedia({
  guia,
  conductorId,
  conductorNombre,
  fechaOperacion,
  receptorNombre,
  gps,
  fotoBlob,
  firmaBlob,
}) {
  const id = await offlineDb.colaSubidas.add({
    guia,
    tipo: 'entrega_forza',
    estado: 'PENDIENTE',
    createdAt: Date.now(),
    payload: {
      conductorId,
      conductorNombre,
      fechaOperacion,
      receptorNombre,
      gps,
    },
    fotoBlob,
    firmaBlob,
    errorMsg: null,
  });
  notifyQueueUpdated();
  return id;
}

export async function listPendingUploads() {
  return offlineDb.colaSubidas
    .where('estado')
    .anyOf(['PENDIENTE', 'ERROR'])
    .toArray();
}

export async function countPendingUploads() {
  return offlineDb.colaSubidas
    .where('estado')
    .anyOf(['PENDIENTE', 'ERROR'])
    .count();
}

export async function markUploadSynced(id) {
  await offlineDb.colaSubidas.update(id, {
    estado: 'SINCRONIZADO',
    syncedAt: Date.now(),
    errorMsg: null,
  });
  notifyQueueUpdated();
}

export async function removePendingUpload(id) {
  await offlineDb.colaSubidas.delete(id);
  notifyQueueUpdated();
}

/**
 * Procesa la cola offline con un bloqueo de concurrencia para evitar subidas duplicadas.
 * Al completarse con éxito, elimina el registro de Dexie para liberar espacio de Blobs.
 */
export async function syncPendingQueue(uploadDeliveryFn) {
  if (typeof uploadDeliveryFn !== 'function') {
    throw new Error('Se requiere una función de subida para sincronizar la cola.');
  }

  if (activeSyncPromise) {
    return activeSyncPromise;
  }

  activeSyncPromise = (async () => {
    const items = await listPendingUploads();
    let synced = 0;
    let failed = 0;

    for (const item of items) {
      try {
        await uploadDeliveryFn(item);
        await offlineDb.colaSubidas.delete(item.id);
        synced += 1;
      } catch (err) {
        failed += 1;
        await offlineDb.colaSubidas.update(item.id, {
          estado: 'ERROR',
          errorMsg: err?.message || 'Error al sincronizar evidencia.',
          lastAttemptAt: Date.now(),
        });
      }
    }

    const remaining = await countPendingUploads();
    notifyQueueUpdated();
    return { synced, failed, remaining };
  })();

  try {
    return await activeSyncPromise;
  } finally {
    activeSyncPromise = null;
  }
}

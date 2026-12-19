import {
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { getDownloadURL, ref, uploadBytes } from 'firebase/storage';
import {
  COLECCIONES,
  db,
  ESTADOS_PAQUETE,
  isFirebaseConfigured,
  storage,
} from '../config/firebase';
import { getLocalDateKey } from '../utils/dateHelper';
import { enqueueDeliveryMedia, syncPendingQueue } from './offlineService';

export { ESTADOS_PAQUETE };

function assertFirestoreConfigured() {
  if (!isFirebaseConfigured || !db) {
    throw new Error(
      'Firestore no está configurado. Revisa tu archivo .env con las claves VITE_FIREBASE_*.',
    );
  }
}

/**
 * Normaliza el código de guía de barras para usarlo como ID único del documento en Firestore.
 */
export function normalizarGuia(rawGuia) {
  return String(rawGuia ?? '')
    .trim()
    .toUpperCase()
    .replace(/\s+/g, '');
}

function getTimestampMillis(value) {
  if (!value) return 0;
  if (typeof value?.toMillis === 'function') return value.toMillis();
  if (typeof value?.toDate === 'function') return value.toDate().getTime();
  const parsed = new Date(value).getTime();
  return Number.isNaN(parsed) ? 0 : parsed;
}

async function uploadEvidenceBlob(path, blob, contentType) {
  if (!storage) {
    throw new Error('Firebase Storage no está disponible.');
  }
  const storageRef = ref(storage, path);
  await uploadBytes(storageRef, blob, { contentType });
  const url = await getDownloadURL(storageRef);
  return { url, path };
}

export async function obtenerPaquete(guia) {
  assertFirestoreConfigured();
  const guiaId = normalizarGuia(guia);
  if (!guiaId) {
    throw new Error('Número de guía inválido.');
  }
  const snap = await getDoc(doc(db, COLECCIONES.PAQUETES, guiaId));
  return snap.exists() ? { id: snap.id, ...snap.data() } : null;
}

/**
 * Registra la salida a ruta usando la guía como ID de documento para evitar duplicados entre conductores.
 * No usa runTransaction para mantener compatibilidad con persistencia offline de Firestore.
 */
export async function registrarSalidaPaquete({
  guia,
  conductorId,
  conductorNombre,
  proveedor = 'TEMU',
  fechaOperacion,
}) {
  assertFirestoreConfigured();
  const guiaId = normalizarGuia(guia);
  if (!guiaId) {
    throw new Error('Número de guía requerido.');
  }

  const docRef = doc(db, COLECCIONES.PAQUETES, guiaId);
  const existente = await getDoc(docRef);
  if (existente.exists()) {
    const data = existente.data();
    const owner = data.conductorNombre || data.conductorId || 'otro conductor';
    throw new Error(
      `Guía duplicada: ${guiaId} ya fue escaneada por ${owner} (estado: ${data.estado || 'DESCONOCIDO'}).`,
    );
  }

  const payload = {
    guia: guiaId,
    proveedor,
    estado: ESTADOS_PAQUETE.EN_RUTA,
    fechaOperacion: fechaOperacion || getLocalDateKey(),
    conductorId: conductorId || null,
    conductorNombre: conductorNombre || '',
    fechaSalida: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  await setDoc(docRef, payload);
  return { id: guiaId, ...payload };
}

/**
 * Sube foto + DUI (JPEG) y firma (PNG) a Firebase Storage organizadas por fecha y conductor.
 */
export async function subirEvidenciaEntrega({
  guia,
  conductorId,
  fechaOperacion,
  fotoBlob,
  firmaBlob,
}) {
  const guiaId = normalizarGuia(guia);
  const fecha = fechaOperacion || getLocalDateKey();
  const driverFolder = conductorId || 'sin_conductor';

  const fotoRes = await uploadEvidenceBlob(
    `evidencias/${fecha}/${driverFolder}/${guiaId}_foto_dui.jpg`,
    fotoBlob,
    'image/jpeg',
  );
  const firmaRes = await uploadEvidenceBlob(
    `evidencias/${fecha}/${driverFolder}/${guiaId}_firma.png`,
    firmaBlob,
    'image/png',
  );

  return {
    fotoUrl: fotoRes.url,
    fotoPath: fotoRes.path,
    firmaUrl: firmaRes.url,
    firmaPath: firmaRes.path,
  };
}

/**
 * Registra una entrega Forza (nombre receptor, firma, foto + DUI comprimida y GPS snapshot).
 * Si no hay señal o falla la subida por red, guarda las imágenes en Dexie y actualiza Firestore localmente.
 */
export async function registrarEntregaForza({
  guia,
  conductorId,
  conductorNombre,
  fechaOperacion,
  receptorNombre,
  fotoBlob,
  firmaBlob,
  gps,
}) {
  assertFirestoreConfigured();
  const guiaId = normalizarGuia(guia);
  if (!guiaId) throw new Error('Número de guía requerido.');
  if (!receptorNombre?.trim()) throw new Error('El nombre de quien recibe es obligatorio.');
  if (!fotoBlob) throw new Error('La foto del paquete + DUI es obligatoria.');
  if (!firmaBlob) throw new Error('La firma del receptor es obligatoria.');
  if (!gps || typeof gps.lat !== 'number' || typeof gps.lng !== 'number') {
    throw new Error('Las coordenadas GPS son obligatorias para registrar la entrega.');
  }

  const fecha = fechaOperacion || getLocalDateKey();
  const entregaISO = new Date().toISOString();
  const docRef = doc(db, COLECCIONES.PAQUETES, guiaId);

  const baseData = {
    guia: guiaId,
    estado: ESTADOS_PAQUETE.ENTREGADO_PENDIENTE_FORZA,
    receptorNombre: receptorNombre.trim(),
    gps,
    fechaOperacion: fecha,
    conductorId: conductorId || null,
    conductorNombre: conductorNombre || '',
    fechaEntrega: serverTimestamp(),
    fechaEntregaISO: entregaISO,
    updatedAt: serverTimestamp(),
  };

  const canTryUpload = typeof navigator === 'undefined' ? true : navigator.onLine;

  if (canTryUpload) {
    try {
      const media = await subirEvidenciaEntrega({
        guia: guiaId,
        conductorId,
        fechaOperacion: fecha,
        fotoBlob,
        firmaBlob,
      });

      await setDoc(
        docRef,
        {
          ...baseData,
          ...media,
          pendienteSyncMedia: false,
        },
        { merge: true },
      );

      return { id: guiaId, offlineQueued: false, ...media };
    } catch (uploadError) {
      // Si falla la subida por red, se resguarda en cola Dexie para no bloquear al conductor
      console.warn('Subida inmediata falló; encolando evidencia en Dexie:', uploadError);
    }
  }

  await enqueueDeliveryMedia({
    guia: guiaId,
    conductorId,
    conductorNombre,
    fechaOperacion: fecha,
    receptorNombre: receptorNombre.trim(),
    gps,
    fotoBlob,
    firmaBlob,
  });

  await setDoc(
    docRef,
    {
      ...baseData,
      pendienteSyncMedia: true,
    },
    { merge: true },
  );

  return { id: guiaId, offlineQueued: true };
}

/**
 * Sincroniza la cola Dexie de fotos/firmas pendientes hacia Firebase Storage y Firestore.
 */
export async function sincronizarColaEntregas() {
  if (!isFirebaseConfigured || !db || !storage) {
    return { synced: 0, failed: 0, remaining: 0 };
  }

  return syncPendingQueue(async (item) => {
    if (item.tipo !== 'entrega_forza') return;
    const { conductorId, fechaOperacion } = item.payload || {};
    const guiaId = normalizarGuia(item.guia);

    const media = await subirEvidenciaEntrega({
      guia: guiaId,
      conductorId,
      fechaOperacion,
      fotoBlob: item.fotoBlob,
      firmaBlob: item.firmaBlob,
    });

    await updateDoc(doc(db, COLECCIONES.PAQUETES, guiaId), {
      ...media,
      pendienteSyncMedia: false,
      updatedAt: serverTimestamp(),
    });
  });
}

export async function registrarDevolucion({ guia, conductorId, motivo = '' }) {
  assertFirestoreConfigured();
  const guiaId = normalizarGuia(guia);
  if (!guiaId) throw new Error('Número de guía requerido.');

  const docRef = doc(db, COLECCIONES.PAQUETES, guiaId);
  const snap = await getDoc(docRef);
  if (!snap.exists()) {
    throw new Error(`La guía ${guiaId} no existe en el registro de salidas.`);
  }
  const actual = snap.data();
  if (actual.estado === ESTADOS_PAQUETE.LIQUIDADO_FORZA) {
    throw new Error(`La guía ${guiaId} ya está liquidada en Forza y no puede devolverse.`);
  }

  await updateDoc(docRef, {
    estado: ESTADOS_PAQUETE.DEVUELTO,
    devueltoPor: conductorId || null,
    motivoDevolucion: motivo.trim(),
    fechaDevolucion: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  return { id: guiaId, estado: ESTADOS_PAQUETE.DEVUELTO };
}

export async function marcarLiquidadoForza({ guia, adminId }) {
  assertFirestoreConfigured();
  const guiaId = normalizarGuia(guia);
  if (!guiaId) throw new Error('Número de guía requerido.');

  await updateDoc(doc(db, COLECCIONES.PAQUETES, guiaId), {
    estado: ESTADOS_PAQUETE.LIQUIDADO_FORZA,
    liquidadoPor: adminId || null,
    fechaLiquidacion: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
}

export async function listarPaquetesConductorFecha(conductorId, fechaOperacion) {
  assertFirestoreConfigured();
  const q = query(
    collection(db, COLECCIONES.PAQUETES),
    where('conductorId', '==', conductorId),
    where('fechaOperacion', '==', fechaOperacion),
  );
  const snap = await getDocs(q);
  return snap.docs
    .map((d) => ({ id: d.id, ...d.data() }))
    .sort((a, b) => getTimestampMillis(b.updatedAt) - getTimestampMillis(a.updatedAt));
}

export async function listarPaquetesPorFecha(fechaOperacion) {
  assertFirestoreConfigured();
  const q = query(
    collection(db, COLECCIONES.PAQUETES),
    where('fechaOperacion', '==', fechaOperacion),
  );
  const snap = await getDocs(q);
  return snap.docs
    .map((d) => ({ id: d.id, ...d.data() }))
    .sort((a, b) => getTimestampMillis(b.updatedAt) - getTimestampMillis(a.updatedAt));
}

export async function listarPaquetesPorRangoFechas(fechaInicio, fechaFin) {
  assertFirestoreConfigured();
  const q = query(
    collection(db, COLECCIONES.PAQUETES),
    where('fechaOperacion', '>=', fechaInicio),
    where('fechaOperacion', '<=', fechaFin),
  );
  const snap = await getDocs(q);
  return snap.docs
    .map((d) => ({ id: d.id, ...d.data() }))
    .sort((a, b) => (b.fechaOperacion || '').localeCompare(a.fechaOperacion || ''));
}

export async function listarPaquetesForza(estadoFiltro = null) {
  assertFirestoreConfigured();
  const estados = estadoFiltro
    ? [estadoFiltro]
    : [ESTADOS_PAQUETE.ENTREGADO_PENDIENTE_FORZA, ESTADOS_PAQUETE.LIQUIDADO_FORZA];

  const q = query(
    collection(db, COLECCIONES.PAQUETES),
    where('estado', 'in', estados),
  );
  const snap = await getDocs(q);
  return snap.docs
    .map((d) => ({ id: d.id, ...d.data() }))
    .sort(
      (a, b) =>
        getTimestampMillis(b.fechaEntrega || b.updatedAt) -
        getTimestampMillis(a.fechaEntrega || a.updatedAt),
    );
}

export async function guardarCierreRuta({
  fechaOperacion,
  conductorId,
  conductorNombre,
  totalSalidas,
  totalEntregados,
  totalDevueltos,
  totalFaltantes,
  guiasFaltantes = [],
  cerradoEnCero = false,
  observaciones = '',
}) {
  assertFirestoreConfigured();
  const fecha = fechaOperacion || getLocalDateKey();
  const cierreId = `${fecha}_${conductorId}`;
  const cuadrado =
    totalFaltantes === 0 && totalSalidas === totalEntregados + totalDevueltos;

  const payload = {
    fechaOperacion: fecha,
    conductorId,
    conductorNombre: conductorNombre || '',
    totalSalidas,
    totalEntregados,
    totalDevueltos,
    totalFaltantes,
    guiasFaltantes,
    cerradoEnCero: Boolean(cerradoEnCero),
    cuadrado,
    observaciones: observaciones.trim(),
    fechaCierre: serverTimestamp(),
  };

  await setDoc(doc(db, COLECCIONES.CIERRES_RUTA, cierreId), payload, { merge: true });
  return { id: cierreId, ...payload };
}

export async function obtenerCierreRuta(fechaOperacion, conductorId) {
  assertFirestoreConfigured();
  const snap = await getDoc(
    doc(db, COLECCIONES.CIERRES_RUTA, `${fechaOperacion}_${conductorId}`),
  );
  return snap.exists() ? { id: snap.id, ...snap.data() } : null;
}

export async function listarCierresPorFecha(fechaOperacion) {
  assertFirestoreConfigured();
  const q = query(
    collection(db, COLECCIONES.CIERRES_RUTA),
    where('fechaOperacion', '==', fechaOperacion),
  );
  const snap = await getDocs(q);
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
}

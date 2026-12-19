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
  ACCIONES_HISTORIAL,
  COLECCIONES,
  CUSTODIO_TIPO,
  db,
  ESTADOS_PAQUETE,
  isFirebaseConfigured,
  storage,
} from '../config/firebase';
import { getLocalDateKey } from '../utils/dateHelper';
import {
  demoGuardarCierreRuta,
  demoListarCierresPorFecha,
  demoListarCustodiaPendienteConductor,
  demoListarPaquetesConductorFecha,
  demoListarPaquetesForza,
  demoListarPaquetesPorFecha,
  demoListarPaquetesPorRangoFechas,
  demoListarPaquetesTodos,
  demoMarcarEntregadosJitEnBloque,
  demoMarcarLiquidadoForza,
  demoObtenerCierreRuta,
  demoObtenerPaquete,
  demoRegistrarCustodiaConductor,
  demoRegistrarDevolucion,
  demoRegistrarEntregaForza,
  demoRegistrarIngresoBodega,
  demoRegistrarSalidaPaquete,
} from './demoStore';
import { enqueueDeliveryMedia, syncPendingQueue } from './offlineService';

export { ESTADOS_PAQUETE, CUSTODIO_TIPO, ACCIONES_HISTORIAL };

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

function makeHistoryEvent({
  accion,
  actorId,
  actorNombre,
  conductorId,
  conductorNombre,
  motivo = '',
  fecha = new Date().toISOString(),
}) {
  return {
    accion,
    fecha,
    actorId: actorId || conductorId || null,
    actorNombre: actorNombre || conductorNombre || 'Sistema',
    conductorId: conductorId || null,
    conductorNombre: conductorNombre || '',
    motivo: motivo || '',
  };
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
  if (!isFirebaseConfigured) return demoObtenerPaquete(guia);
  assertFirestoreConfigured();
  const guiaId = normalizarGuia(guia);
  if (!guiaId) {
    throw new Error('Número de guía inválido.');
  }
  const snap = await getDoc(doc(db, COLECCIONES.PAQUETES, guiaId));
  return snap.exists() ? { id: snap.id, ...snap.data() } : null;
}

/**
 * Registra la salida a ruta usando la guía como ID de documento.
 * Soporta cadena de custodia:
 * - Guía nueva: crea EN_RUTA (intento #1).
 * - Guía EN_BODEGA o DEVUELTO: cualquier conductor puede reasignarla (intento #N+1).
 * - Guía EN_CUSTODIA_CONDUCTOR: solo el mismo conductor puede sacarla; otro requiere ingreso previo a Bodega.
 * - Guía EN_RUTA de otro conductor o mismo día: bloquea duplicado.
 */
export async function registrarSalidaPaquete({
  guia,
  conductorId,
  conductorNombre,
  proveedor = 'TEMU',
  fechaOperacion,
}) {
  if (!isFirebaseConfigured) {
    return demoRegistrarSalidaPaquete({
      guia,
      conductorId,
      conductorNombre,
      proveedor,
      fechaOperacion,
    });
  }
  assertFirestoreConfigured();
  const guiaId = normalizarGuia(guia);
  if (!guiaId) {
    throw new Error('Número de guía requerido.');
  }

  const fechaHoy = fechaOperacion || getLocalDateKey();
  const nowISO = new Date().toISOString();
  const docRef = doc(db, COLECCIONES.PAQUETES, guiaId);
  const existenteSnap = await getDoc(docRef);

  if (!existenteSnap.exists()) {
    const historial = [
      makeHistoryEvent({
        accion: ACCIONES_HISTORIAL.SALIDA_RUTA,
        actorId: conductorId,
        actorNombre: conductorNombre,
        conductorId,
        conductorNombre,
        motivo: `Carga matutina (${proveedor})`,
        fecha: nowISO,
      }),
    ];

    const payload = {
      guia: guiaId,
      proveedor,
      estado: ESTADOS_PAQUETE.EN_RUTA,
      custodioTipo: CUSTODIO_TIPO.CONDUCTOR,
      custodioActualNombre: conductorNombre || conductorId || 'Conductor',
      intentos: 1,
      fechaOperacion: fechaHoy,
      conductorId: conductorId || null,
      conductorNombre: conductorNombre || '',
      fechaSalida: serverTimestamp(),
      updatedAt: serverTimestamp(),
      historial,
    };

    await setDoc(docRef, payload);
    return {
      id: guiaId,
      reasignado: false,
      ...payload,
      fechaSalida: nowISO,
      updatedAt: nowISO,
    };
  }

  const existente = existenteSnap.data();
  const owner = existente.conductorNombre || existente.conductorId || 'otro conductor';
  const prevHistorial = Array.isArray(existente.historial) ? existente.historial : [];
  const nextIntentos = (existente.intentos || 1) + 1;

  if (
    existente.estado === ESTADOS_PAQUETE.EN_BODEGA ||
    existente.estado === ESTADOS_PAQUETE.DEVUELTO
  ) {
    const historial = [
      ...prevHistorial,
      makeHistoryEvent({
        accion: ACCIONES_HISTORIAL.REASIGNADO_RUTA,
        actorId: conductorId,
        actorNombre: conductorNombre,
        conductorId,
        conductorNombre,
        motivo: 'Reasignado desde Bodega',
        fecha: nowISO,
      }),
    ];
    const updateData = {
      proveedor: existente.proveedor || proveedor,
      estado: ESTADOS_PAQUETE.EN_RUTA,
      custodioTipo: CUSTODIO_TIPO.CONDUCTOR,
      custodioActualNombre: conductorNombre || conductorId || 'Conductor',
      intentos: nextIntentos,
      ultimoConductorId: existente.conductorId || null,
      ultimoConductorNombre: existente.conductorNombre || '',
      conductorId: conductorId || null,
      conductorNombre: conductorNombre || '',
      fechaOperacion: fechaHoy,
      fechaSalida: serverTimestamp(),
      updatedAt: serverTimestamp(),
      historial,
    };
    await updateDoc(docRef, updateData);
    return {
      id: guiaId,
      guia: guiaId,
      reasignado: true,
      origenAnterior: 'BODEGA',
      ...existente,
      ...updateData,
      fechaSalida: nowISO,
      updatedAt: nowISO,
    };
  }

  if (existente.estado === ESTADOS_PAQUETE.EN_CUSTODIA_CONDUCTOR) {
    if (existente.conductorId === conductorId) {
      const historial = [
        ...prevHistorial,
        makeHistoryEvent({
          accion: ACCIONES_HISTORIAL.REASIGNADO_RUTA,
          actorId: conductorId,
          actorNombre: conductorNombre,
          conductorId,
          conductorNombre,
          motivo: 'Reintento desde custodia del conductor',
          fecha: nowISO,
        }),
      ];
      const updateData = {
        estado: ESTADOS_PAQUETE.EN_RUTA,
        custodioTipo: CUSTODIO_TIPO.CONDUCTOR,
        custodioActualNombre: conductorNombre || conductorId || 'Conductor',
        intentos: nextIntentos,
        fechaOperacion: fechaHoy,
        fechaSalida: serverTimestamp(),
        updatedAt: serverTimestamp(),
        historial,
      };
      await updateDoc(docRef, updateData);
      return {
        id: guiaId,
        guia: guiaId,
        reasignado: true,
        origenAnterior: 'CUSTODIA',
        ...existente,
        ...updateData,
        fechaSalida: nowISO,
        updatedAt: nowISO,
      };
    }
    throw new Error(
      `Guía ${guiaId} está bajo custodia de ${owner} (en casa/vehículo). Debe ingresar primero a Bodega antes de reasignarse a otro conductor.`,
    );
  }

  if (existente.estado === ESTADOS_PAQUETE.EN_RUTA) {
    if (existente.conductorId === conductorId && existente.fechaOperacion < fechaHoy) {
      const historial = [
        ...prevHistorial,
        makeHistoryEvent({
          accion: ACCIONES_HISTORIAL.REASIGNADO_RUTA,
          actorId: conductorId,
          actorNombre: conductorNombre,
          conductorId,
          conductorNombre,
          motivo: 'Continuación desde día anterior',
          fecha: nowISO,
        }),
      ];
      const updateData = {
        estado: ESTADOS_PAQUETE.EN_RUTA,
        custodioTipo: CUSTODIO_TIPO.CONDUCTOR,
        custodioActualNombre: conductorNombre || conductorId || 'Conductor',
        intentos: nextIntentos,
        fechaOperacion: fechaHoy,
        fechaSalida: serverTimestamp(),
        updatedAt: serverTimestamp(),
        historial,
      };
      await updateDoc(docRef, updateData);
      return {
        id: guiaId,
        guia: guiaId,
        reasignado: true,
        origenAnterior: 'DIA_ANTERIOR',
        ...existente,
        ...updateData,
        fechaSalida: nowISO,
        updatedAt: nowISO,
      };
    }
    throw new Error(
      `Guía duplicada: ${guiaId} ya está EN RUTA con ${owner} (${existente.fechaOperacion}).`,
    );
  }

  throw new Error(
    `La guía ${guiaId} ya fue entregada/liquidada (estado: ${existente.estado}).`,
  );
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
  firmaTrazos = null,
  gps,
}) {
  if (!isFirebaseConfigured) {
    return demoRegistrarEntregaForza({
      guia,
      conductorId,
      conductorNombre,
      fechaOperacion,
      receptorNombre,
      fotoBlob,
      firmaBlob,
      firmaTrazos,
      gps,
    });
  }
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
  const cleanReceptor = receptorNombre.trim();
  const docRef = doc(db, COLECCIONES.PAQUETES, guiaId);

  let prevHistorial = [];
  let intentos = 1;
  try {
    const snap = await getDoc(docRef);
    if (snap.exists()) {
      const data = snap.data();
      prevHistorial = Array.isArray(data.historial) ? data.historial : [];
      intentos = data.intentos || 1;
    }
  } catch {
    // Continuar con historial mínimo si falla lectura offline inicial
  }

  const historial = [
    ...prevHistorial,
    makeHistoryEvent({
      accion: ACCIONES_HISTORIAL.ENTREGADO_FORZA,
      actorId: conductorId,
      actorNombre: conductorNombre,
      conductorId,
      conductorNombre,
      motivo: `Recibe: ${cleanReceptor}`,
      fecha: entregaISO,
    }),
  ];

  const baseData = {
    guia: guiaId,
    estado: ESTADOS_PAQUETE.ENTREGADO_PENDIENTE_FORZA,
    custodioTipo: CUSTODIO_TIPO.ENTREGADO,
    custodioActualNombre: `Cliente: ${cleanReceptor}`,
    intentos,
    receptorNombre: cleanReceptor,
    gps,
    fechaOperacion: fecha,
    conductorId: conductorId || null,
    conductorNombre: conductorNombre || '',
    fechaEntrega: serverTimestamp(),
    fechaEntregaISO: entregaISO,
    updatedAt: serverTimestamp(),
    ...(Array.isArray(firmaTrazos) && firmaTrazos.length > 0
      ? { firmaTrazos }
      : {}),
    historial,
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
      console.warn('Subida inmediata falló; encolando evidencia en Dexie:', uploadError);
    }
  }

  await enqueueDeliveryMedia({
    guia: guiaId,
    conductorId,
    conductorNombre,
    fechaOperacion: fecha,
    receptorNombre: cleanReceptor,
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

/**
 * Registra el ingreso físico del paquete a Bodega (libera custodia del conductor y permite reasignación futura).
 */
export async function registrarIngresoBodega({
  guia,
  actorId,
  actorNombre,
  motivo = '',
}) {
  if (!isFirebaseConfigured) {
    return demoRegistrarIngresoBodega({ guia, actorId, actorNombre, motivo });
  }
  assertFirestoreConfigured();
  const guiaId = normalizarGuia(guia);
  if (!guiaId) throw new Error('Número de guía requerido.');

  const docRef = doc(db, COLECCIONES.PAQUETES, guiaId);
  const snap = await getDoc(docRef);
  if (!snap.exists()) {
    throw new Error(`La guía ${guiaId} no existe en el registro de salidas.`);
  }
  const actual = snap.data();
  if (
    actual.estado === ESTADOS_PAQUETE.LIQUIDADO_FORZA ||
    actual.estado === ESTADOS_PAQUETE.ENTREGADO_PENDIENTE_FORZA ||
    actual.estado === ESTADOS_PAQUETE.ENTREGADO_JIT
  ) {
    throw new Error(
      `La guía ${guiaId} ya está entregada/liquidada y no puede ingresar a Bodega.`,
    );
  }

  const nowISO = new Date().toISOString();
  const prevHistorial = Array.isArray(actual.historial) ? actual.historial : [];
  const motivoClean = motivo.trim() || 'Devolución física en Bodega';
  const historial = [
    ...prevHistorial,
    makeHistoryEvent({
      accion: ACCIONES_HISTORIAL.INGRESO_BODEGA,
      actorId,
      actorNombre: actorNombre || actorId || 'Bodega',
      conductorId: actual.conductorId,
      conductorNombre: actual.conductorNombre,
      motivo: motivoClean,
      fecha: nowISO,
    }),
  ];

  const updateData = {
    estado: ESTADOS_PAQUETE.EN_BODEGA,
    custodioTipo: CUSTODIO_TIPO.BODEGA,
    custodioActualNombre: 'Bodega Central',
    ultimoConductorId: actual.conductorId || null,
    ultimoConductorNombre: actual.conductorNombre || '',
    recibidoEnBodegaPor: actorNombre || actorId || 'Bodega',
    devueltoPor: actorId || null,
    motivoDevolucion: motivoClean,
    fechaDevolucion: serverTimestamp(),
    updatedAt: serverTimestamp(),
    historial,
  };

  await updateDoc(docRef, updateData);
  return {
    id: guiaId,
    guia: guiaId,
    ...actual,
    ...updateData,
    fechaDevolucion: nowISO,
    updatedAt: nowISO,
  };
}

export async function registrarDevolucion({
  guia,
  conductorId,
  conductorNombre,
  motivo = '',
}) {
  if (!isFirebaseConfigured) {
    return demoRegistrarDevolucion({ guia, conductorId, conductorNombre, motivo });
  }
  return registrarIngresoBodega({
    guia,
    actorId: conductorId,
    actorNombre: conductorNombre || conductorId,
    motivo,
  });
}

/**
 * Registra que un paquete permanece en casa o vehículo del conductor para reintento al día siguiente.
 */
export async function registrarCustodiaConductor({
  guia,
  conductorId,
  conductorNombre,
  motivo = '',
}) {
  if (!isFirebaseConfigured) {
    return demoRegistrarCustodiaConductor({
      guia,
      conductorId,
      conductorNombre,
      motivo,
    });
  }
  assertFirestoreConfigured();
  const guiaId = normalizarGuia(guia);
  if (!guiaId) throw new Error('Número de guía requerido.');

  const docRef = doc(db, COLECCIONES.PAQUETES, guiaId);
  const snap = await getDoc(docRef);
  if (!snap.exists()) {
    throw new Error(`La guía ${guiaId} no existe en el registro de salidas.`);
  }
  const actual = snap.data();
  if (
    actual.estado === ESTADOS_PAQUETE.LIQUIDADO_FORZA ||
    actual.estado === ESTADOS_PAQUETE.ENTREGADO_PENDIENTE_FORZA ||
    actual.estado === ESTADOS_PAQUETE.ENTREGADO_JIT
  ) {
    throw new Error(
      `La guía ${guiaId} ya está entregada/liquidada y no puede marcarse en custodia.`,
    );
  }
  if (conductorId && actual.conductorId && actual.conductorId !== conductorId) {
    throw new Error(
      `La guía ${guiaId} está asignada a ${actual.conductorNombre || actual.conductorId}.`,
    );
  }

  const nowISO = new Date().toISOString();
  const prevHistorial = Array.isArray(actual.historial) ? actual.historial : [];
  const driverName = conductorNombre || actual.conductorNombre || 'Conductor';
  const motivoClean = motivo.trim() || 'Retenido para reintento mañana';
  const historial = [
    ...prevHistorial,
    makeHistoryEvent({
      accion: ACCIONES_HISTORIAL.RETENIDO_CONDUCTOR,
      actorId: conductorId || actual.conductorId,
      actorNombre: driverName,
      conductorId: actual.conductorId,
      conductorNombre: actual.conductorNombre,
      motivo: motivoClean,
      fecha: nowISO,
    }),
  ];

  const updateData = {
    estado: ESTADOS_PAQUETE.EN_CUSTODIA_CONDUCTOR,
    custodioTipo: CUSTODIO_TIPO.CONDUCTOR,
    custodioActualNombre: `${driverName} (En casa/vehículo)`,
    motivoCustodia: motivoClean,
    updatedAt: serverTimestamp(),
    historial,
  };

  await updateDoc(docRef, updateData);
  return {
    id: guiaId,
    guia: guiaId,
    ...actual,
    ...updateData,
    updatedAt: nowISO,
  };
}

/**
 * Confirma en bloque paquetes TEMU/JIT que ya fueron entregados en la app propia de JIT.
 */
export async function marcarEntregadosJitEnBloque({
  guias = [],
  conductorId,
  conductorNombre,
}) {
  if (!isFirebaseConfigured) {
    return demoMarcarEntregadosJitEnBloque({ guias, conductorId, conductorNombre });
  }
  assertFirestoreConfigured();
  const nowISO = new Date().toISOString();
  const updatedList = [];

  for (const rawGuia of guias) {
    const guiaId = normalizarGuia(rawGuia);
    if (!guiaId) continue;

    const docRef = doc(db, COLECCIONES.PAQUETES, guiaId);
    const snap = await getDoc(docRef);
    if (!snap.exists()) continue;
    const actual = snap.data();
    if (actual.estado !== ESTADOS_PAQUETE.EN_RUTA) continue;
    if (conductorId && actual.conductorId && actual.conductorId !== conductorId) continue;

    const prevHistorial = Array.isArray(actual.historial) ? actual.historial : [];
    const historial = [
      ...prevHistorial,
      makeHistoryEvent({
        accion: ACCIONES_HISTORIAL.ENTREGADO_JIT,
        actorId: conductorId || actual.conductorId,
        actorNombre: conductorNombre || actual.conductorNombre,
        conductorId: actual.conductorId,
        conductorNombre: actual.conductorNombre,
        motivo: 'Confirmado en cierre (entregado en app JIT)',
        fecha: nowISO,
      }),
    ];

    const updateData = {
      estado: ESTADOS_PAQUETE.ENTREGADO_JIT,
      custodioTipo: CUSTODIO_TIPO.ENTREGADO,
      custodioActualNombre: 'Entregado (App JIT)',
      fechaEntrega: serverTimestamp(),
      fechaEntregaISO: nowISO,
      updatedAt: serverTimestamp(),
      historial,
    };

    await updateDoc(docRef, updateData);
    updatedList.push({
      id: guiaId,
      guia: guiaId,
      ...actual,
      ...updateData,
      fechaEntrega: nowISO,
      updatedAt: nowISO,
    });
  }

  return { count: updatedList.length, updated: updatedList };
}

export async function marcarLiquidadoForza({ guia, adminId, adminNombre }) {
  if (!isFirebaseConfigured) {
    return demoMarcarLiquidadoForza({ guia, adminId, adminNombre });
  }
  assertFirestoreConfigured();
  const guiaId = normalizarGuia(guia);
  if (!guiaId) throw new Error('Número de guía requerido.');

  const docRef = doc(db, COLECCIONES.PAQUETES, guiaId);
  const snap = await getDoc(docRef);
  const actual = snap.exists() ? snap.data() : {};
  const nowISO = new Date().toISOString();
  const prevHistorial = Array.isArray(actual.historial) ? actual.historial : [];
  const historial = [
    ...prevHistorial,
    makeHistoryEvent({
      accion: ACCIONES_HISTORIAL.LIQUIDADO_FORZA,
      actorId: adminId,
      actorNombre: adminNombre || 'Administrador',
      conductorId: actual.conductorId,
      conductorNombre: actual.conductorNombre,
      motivo: 'Liquidado en panel Forza',
      fecha: nowISO,
    }),
  ];

  await updateDoc(docRef, {
    estado: ESTADOS_PAQUETE.LIQUIDADO_FORZA,
    custodioTipo: CUSTODIO_TIPO.ENTREGADO,
    custodioActualNombre:
      actual.custodioActualNombre ||
      (actual.receptorNombre ? `Cliente: ${actual.receptorNombre}` : 'Cliente'),
    liquidadoPor: adminId || null,
    fechaLiquidacion: serverTimestamp(),
    updatedAt: serverTimestamp(),
    historial,
  });
}

export async function listarCustodiaPendienteConductor(conductorId, fechaHoy) {
  if (!isFirebaseConfigured) {
    return demoListarCustodiaPendienteConductor(conductorId, fechaHoy);
  }
  assertFirestoreConfigured();
  const today = fechaHoy || getLocalDateKey();
  const q = query(
    collection(db, COLECCIONES.PAQUETES),
    where('conductorId', '==', conductorId),
    where('estado', 'in', [
      ESTADOS_PAQUETE.EN_CUSTODIA_CONDUCTOR,
      ESTADOS_PAQUETE.EN_RUTA,
    ]),
  );
  const snap = await getDocs(q);
  return snap.docs
    .map((d) => ({ id: d.id, ...d.data() }))
    .filter(
      (p) =>
        p.estado === ESTADOS_PAQUETE.EN_CUSTODIA_CONDUCTOR ||
        (p.estado === ESTADOS_PAQUETE.EN_RUTA && p.fechaOperacion < today),
    )
    .sort((a, b) => (a.fechaOperacion || '').localeCompare(b.fechaOperacion || ''));
}

export async function listarPaquetesTodos() {
  if (!isFirebaseConfigured) {
    return demoListarPaquetesTodos();
  }
  assertFirestoreConfigured();
  const snap = await getDocs(collection(db, COLECCIONES.PAQUETES));
  return snap.docs
    .map((d) => ({ id: d.id, ...d.data() }))
    .sort((a, b) => getTimestampMillis(b.updatedAt) - getTimestampMillis(a.updatedAt));
}

export async function listarPaquetesConductorFecha(conductorId, fechaOperacion) {
  if (!isFirebaseConfigured) {
    return demoListarPaquetesConductorFecha(conductorId, fechaOperacion);
  }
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
  if (!isFirebaseConfigured) {
    return demoListarPaquetesPorFecha(fechaOperacion);
  }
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
  if (!isFirebaseConfigured) {
    return demoListarPaquetesPorRangoFechas(fechaInicio, fechaFin);
  }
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
  if (!isFirebaseConfigured) {
    return demoListarPaquetesForza(estadoFiltro);
  }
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
  totalDevueltos = 0,
  totalEnBodega = 0,
  totalEnCustodia = 0,
  totalFaltantes = 0,
  guiasFaltantes = [],
  guiasEnCustodia = [],
  cerradoEnCero = false,
  observaciones = '',
}) {
  if (!isFirebaseConfigured) {
    return demoGuardarCierreRuta({
      fechaOperacion,
      conductorId,
      conductorNombre,
      totalSalidas,
      totalEntregados,
      totalDevueltos,
      totalEnBodega,
      totalEnCustodia,
      totalFaltantes,
      guiasFaltantes,
      guiasEnCustodia,
      cerradoEnCero,
      observaciones,
    });
  }
  assertFirestoreConfigured();
  const fecha = fechaOperacion || getLocalDateKey();
  const cierreId = `${fecha}_${conductorId}`;
  const bodegaCount = totalEnBodega || totalDevueltos;
  const cuadrado =
    totalFaltantes === 0 &&
    totalSalidas === totalEntregados + bodegaCount + totalEnCustodia;

  const payload = {
    fechaOperacion: fecha,
    conductorId,
    conductorNombre: conductorNombre || '',
    totalSalidas,
    totalEntregados,
    totalDevueltos: bodegaCount,
    totalEnBodega: bodegaCount,
    totalEnCustodia,
    totalFaltantes,
    guiasFaltantes,
    guiasEnCustodia,
    cerradoEnCero: Boolean(cerradoEnCero),
    cuadrado,
    observaciones: observaciones.trim(),
    fechaCierre: serverTimestamp(),
  };

  await setDoc(doc(db, COLECCIONES.CIERRES_RUTA, cierreId), payload, { merge: true });
  return { id: cierreId, ...payload };
}

export async function obtenerCierreRuta(fechaOperacion, conductorId) {
  if (!isFirebaseConfigured) {
    return demoObtenerCierreRuta(fechaOperacion, conductorId);
  }
  assertFirestoreConfigured();
  const snap = await getDoc(
    doc(db, COLECCIONES.CIERRES_RUTA, `${fechaOperacion}_${conductorId}`),
  );
  return snap.exists() ? { id: snap.id, ...snap.data() } : null;
}

export async function listarCierresPorFecha(fechaOperacion) {
  if (!isFirebaseConfigured) {
    return demoListarCierresPorFecha(fechaOperacion);
  }
  assertFirestoreConfigured();
  const q = query(
    collection(db, COLECCIONES.CIERRES_RUTA),
    where('fechaOperacion', '==', fechaOperacion),
  );
  const snap = await getDocs(q);
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
}

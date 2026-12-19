import { getApp, getApps, initializeApp } from 'firebase/app';
import { getAuth } from 'firebase/auth';
import {
  getFirestore,
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
} from 'firebase/firestore';
import { getStorage } from 'firebase/storage';

const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID,
};

export const ESTADOS_PAQUETE = Object.freeze({
  EN_RUTA: 'EN_RUTA',
  EN_BODEGA: 'EN_BODEGA',
  EN_CUSTODIA_CONDUCTOR: 'EN_CUSTODIA_CONDUCTOR',
  ENTREGADO_JIT: 'ENTREGADO_JIT',
  ENTREGADO_PENDIENTE_FORZA: 'ENTREGADO_PENDIENTE_FORZA',
  LIQUIDADO_FORZA: 'LIQUIDADO_FORZA',
  DEVUELTO: 'DEVUELTO',
});

export const CUSTODIO_TIPO = Object.freeze({
  CONDUCTOR: 'CONDUCTOR',
  BODEGA: 'BODEGA',
  ENTREGADO: 'ENTREGADO',
});

export const ACCIONES_HISTORIAL = Object.freeze({
  SALIDA_RUTA: 'SALIDA_RUTA',
  REASIGNADO_RUTA: 'REASIGNADO_RUTA',
  INGRESO_BODEGA: 'INGRESO_BODEGA',
  RETENIDO_CONDUCTOR: 'RETENIDO_CONDUCTOR',
  ENTREGADO_JIT: 'ENTREGADO_JIT',
  ENTREGADO_FORZA: 'ENTREGADO_FORZA',
  LIQUIDADO_FORZA: 'LIQUIDADO_FORZA',
});

export const COLECCIONES = Object.freeze({
  PAQUETES: 'paquetes',
  USUARIOS: 'usuarios',
  CIERRES_RUTA: 'cierres_ruta',
});

export const isFirebaseConfigured = Boolean(
  firebaseConfig.apiKey &&
    firebaseConfig.authDomain &&
    firebaseConfig.projectId &&
    firebaseConfig.storageBucket &&
    firebaseConfig.appId,
);

let app = null;
let auth = null;
let db = null;
let storage = null;

if (isFirebaseConfigured) {
  app = getApps().length ? getApp() : initializeApp(firebaseConfig);
  auth = getAuth(app);
  storage = getStorage(app);

  try {
    db = initializeFirestore(app, {
      localCache: persistentLocalCache({
        tabManager: persistentMultipleTabManager(),
      }),
    });
  } catch {
    // Fallback cuando IndexedDB no está disponible o HMR re-ejecuta el módulo
    db = getFirestore(app);
  }
}

export { app, auth, db, storage };

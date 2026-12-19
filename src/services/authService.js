import {
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signOut,
} from 'firebase/auth';
import { collection, doc, getDoc, getDocs, query, where } from 'firebase/firestore';
import { auth, COLECCIONES, db, isFirebaseConfigured } from '../config/firebase';

function assertFirebaseConfigured() {
  if (!isFirebaseConfigured || !auth || !db) {
    throw new Error(
      'Firebase no está configurado. Copia .env.example a .env y completa las variables VITE_FIREBASE_*.',
    );
  }
}

export async function loginWithEmail(email, password) {
  assertFirebaseConfigured();
  const credential = await signInWithEmailAndPassword(auth, email.trim(), password);
  return credential.user;
}

export async function logout() {
  assertFirebaseConfigured();
  await signOut(auth);
}

export function subscribeToAuthState(callback) {
  if (!isFirebaseConfigured || !auth) {
    callback(null);
    return () => {};
  }
  return onAuthStateChanged(auth, callback);
}

export async function getUserProfile(uid) {
  assertFirebaseConfigured();
  if (!uid) return null;
  const snap = await getDoc(doc(db, COLECCIONES.USUARIOS, uid));
  return snap.exists() ? { id: snap.id, ...snap.data() } : null;
}

export async function listConductores() {
  if (!isFirebaseConfigured || !db) return [];
  const q = query(
    collection(db, COLECCIONES.USUARIOS),
    where('rol', '==', 'conductor'),
  );
  const snap = await getDocs(q);
  return snap.docs
    .map((d) => ({ id: d.id, ...d.data() }))
    .sort((a, b) => (a.nombre || '').localeCompare(b.nombre || '', 'es'));
}

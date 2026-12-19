import { createContext, useContext, useEffect, useState } from 'react';
import { isFirebaseConfigured } from '../config/firebase';
import {
  getUserProfile,
  loginWithEmail,
  logout as firebaseLogout,
  subscribeToAuthState,
} from '../services/authService';

const AuthContext = createContext(null);
const DEMO_ROLE_STORAGE_KEY = 'paquetes_demo_role';

function buildDemoSession(rol = 'conductor', driverNumber = 1) {
  const isAdmin = rol === 'admin';
  const uid = isAdmin ? 'demo-admin' : `demo-conductor-${driverNumber}`;
  const nombre = isAdmin
    ? 'Administrador (Demo)'
    : driverNumber === 1
      ? 'Carlos Mendoza (Demo)'
      : `Conductor ${driverNumber} (Demo)`;

  return {
    user: {
      uid,
      email: isAdmin ? 'admin@demo.local' : `conductor${driverNumber}@demo.local`,
    },
    profile: {
      id: uid,
      nombre,
      rol: isAdmin ? 'admin' : 'conductor',
      unidad: isAdmin ? 'Central' : `Unidad ${String(driverNumber).padStart(2, '0')}`,
      isDemo: true,
    },
  };
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(isFirebaseConfigured);
  const [demoMode, setDemoMode] = useState(false);

  useEffect(() => {
    if (!isFirebaseConfigured) {
      try {
        const savedRole = sessionStorage.getItem(DEMO_ROLE_STORAGE_KEY);
        if (savedRole === 'admin' || savedRole === 'conductor') {
          const session = buildDemoSession(savedRole, 1);
          setDemoMode(true);
          setUser(session.user);
          setProfile(session.profile);
        }
      } catch {
        // Ignorar si sessionStorage no está disponible
      }
      setLoading(false);
      return undefined;
    }

    const unsubscribe = subscribeToAuthState(async (fbUser) => {
      if (!fbUser) {
        setUser(null);
        setProfile(null);
        setLoading(false);
        return;
      }

      setUser(fbUser);
      try {
        const fetchedProfile = await getUserProfile(fbUser.uid);
        if (fetchedProfile) {
          setProfile(fetchedProfile);
        } else {
          setProfile({
            id: fbUser.uid,
            nombre: fbUser.displayName || fbUser.email?.split('@')[0] || 'Usuario',
            rol: 'conductor',
            unidad: '',
            sinPerfilFirestore: true,
          });
        }
      } catch (err) {
        console.error('Error cargando perfil de usuario:', err);
        setProfile({
          id: fbUser.uid,
          nombre: fbUser.email?.split('@')[0] || 'Usuario',
          rol: 'conductor',
          unidad: '',
        });
      } finally {
        setLoading(false);
      }
    });

    return () => unsubscribe();
  }, []);

  async function login(email, password) {
    setDemoMode(false);
    return loginWithEmail(email, password);
  }

  async function logout() {
    if (demoMode) {
      try {
        sessionStorage.removeItem(DEMO_ROLE_STORAGE_KEY);
      } catch {
        // Ignorar si sessionStorage no está disponible
      }
      setDemoMode(false);
      setUser(null);
      setProfile(null);
      return;
    }
    await firebaseLogout();
  }

  /**
   * Permite previsualizar y probar las pantallas localmente con persistencia en IndexedDB.
   */
  function enterDemoMode(rol = 'conductor', driverNumber = 1) {
    if (isFirebaseConfigured) return;
    const normalizedRole = rol === 'admin' ? 'admin' : 'conductor';
    const session = buildDemoSession(normalizedRole, driverNumber);
    try {
      sessionStorage.setItem(DEMO_ROLE_STORAGE_KEY, normalizedRole);
    } catch {
      // Ignorar si sessionStorage no está disponible
    }
    setDemoMode(true);
    setUser(session.user);
    setProfile(session.profile);
  }

  function switchDemoRole() {
    if (isFirebaseConfigured || !demoMode) return null;
    const nextRole = profile?.rol === 'admin' ? 'conductor' : 'admin';
    enterDemoMode(nextRole, 1);
    return nextRole;
  }

  const value = {
    user,
    profile,
    role: profile?.rol || null,
    isAdmin: profile?.rol === 'admin',
    loading,
    demoMode,
    isFirebaseConfigured,
    login,
    logout,
    enterDemoMode,
    switchDemoRole,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth debe utilizarse dentro de AuthProvider.');
  }
  return ctx;
}

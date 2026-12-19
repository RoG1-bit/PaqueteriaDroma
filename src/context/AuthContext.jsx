import { createContext, useContext, useEffect, useState } from 'react';
import { isFirebaseConfigured } from '../config/firebase';
import {
  getUserProfile,
  loginWithEmail,
  logout as firebaseLogout,
  subscribeToAuthState,
} from '../services/authService';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(isFirebaseConfigured);
  const [demoMode, setDemoMode] = useState(false);

  useEffect(() => {
    if (!isFirebaseConfigured) {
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
      setDemoMode(false);
      setUser(null);
      setProfile(null);
      return;
    }
    await firebaseLogout();
  }

  /**
   * Permite previsualizar y probar las pantallas localmente cuando aún no se configura .env.
   */
  function enterDemoMode(rol = 'conductor', driverNumber = 1) {
    if (isFirebaseConfigured) return;
    const isAdmin = rol === 'admin';
    const uid = isAdmin ? 'demo-admin' : `demo-conductor-${driverNumber}`;
    setDemoMode(true);
    setUser({
      uid,
      email: isAdmin ? 'admin@demo.local' : `conductor${driverNumber}@demo.local`,
    });
    setProfile({
      id: uid,
      nombre: isAdmin ? 'Administrador (Demo)' : `Conductor ${driverNumber} (Demo)`,
      rol: isAdmin ? 'admin' : 'conductor',
      unidad: isAdmin ? 'Central' : `Unidad ${String(driverNumber).padStart(2, '0')}`,
      isDemo: true,
    });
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

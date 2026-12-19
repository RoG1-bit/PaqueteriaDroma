import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  Eye,
  Lock,
  Mail,
  Package,
  ShieldCheck,
  Truck,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';

export default function Login() {
  const { login, enterDemoMode, isFirebaseConfigured } = useAuth();
  const navigate = useNavigate();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      await login(email, password);
      navigate('/', { replace: true });
    } catch (err) {
      const code = err?.code || '';
      if (
        code === 'auth/invalid-credential' ||
        code === 'auth/wrong-password' ||
        code === 'auth/user-not-found'
      ) {
        setError('Correo o contraseña incorrectos.');
      } else if (code === 'auth/too-many-requests') {
        setError('Demasiados intentos fallidos. Espera un momento e intenta de nuevo.');
      } else {
        setError(err?.message || 'No se pudo iniciar sesión.');
      }
    } finally {
      setSubmitting(false);
    }
  }

  function handleDemo(rol) {
    enterDemoMode(rol, 1);
    navigate(rol === 'admin' ? '/admin/forza' : '/driver/salida', { replace: true });
  }

  return (
    <div className="flex min-h-full items-center justify-center bg-slate-900 px-4 py-10">
      <div className="w-full max-w-md space-y-5">
        <div className="text-center text-white">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-blue-600 shadow-lg shadow-blue-600/30">
            <Package className="h-8 w-8 text-white" />
          </div>
          <h1 className="mt-4 text-2xl font-bold tracking-tight">
            Control de Paquetes
          </h1>
          <p className="mt-1 text-sm text-slate-300">
            Última Milla · Temu / Forza / JIT
          </p>
        </div>

        <div className="rounded-2xl bg-white p-6 shadow-xl">
          {!isFirebaseConfigured && (
            <div className="mb-5 rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-900">
              <div className="flex items-start gap-2">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                <div>
                  <p className="font-semibold">Firebase aún no configurado</p>
                  <p className="mt-0.5 text-amber-800">
                    Copia <code>.env.example</code> a <code>.env</code> y completa tus
                    claves <code>VITE_FIREBASE_*</code> para conectar Auth, Firestore y
                    Storage.
                  </p>
                </div>
              </div>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label
                htmlFor="login-email"
                className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-600"
              >
                Correo electrónico
              </label>
              <div className="relative">
                <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  id="login-email"
                  type="email"
                  required
                  autoComplete="email"
                  disabled={!isFirebaseConfigured || submitting}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="conductor1@tuempresa.com"
                  className="w-full rounded-xl border border-slate-300 py-2.5 pl-10 pr-3 text-sm text-slate-900 outline-none transition focus:border-blue-600 focus:ring-2 focus:ring-blue-600/20 disabled:bg-slate-100 disabled:text-slate-500"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="login-password"
                className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-600"
              >
                Contraseña
              </label>
              <div className="relative">
                <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  id="login-password"
                  type="password"
                  required
                  autoComplete="current-password"
                  disabled={!isFirebaseConfigured || submitting}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full rounded-xl border border-slate-300 py-2.5 pl-10 pr-3 text-sm text-slate-900 outline-none transition focus:border-blue-600 focus:ring-2 focus:ring-blue-600/20 disabled:bg-slate-100 disabled:text-slate-500"
                />
              </div>
            </div>

            {error && (
              <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={!isFirebaseConfigured || submitting}
              className="w-full rounded-xl bg-blue-600 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:bg-slate-300"
            >
              {submitting ? 'Ingresando...' : 'Iniciar sesión'}
            </button>
          </form>

          {!isFirebaseConfigured && (
            <div className="mt-5 border-t border-slate-200 pt-4">
              <p className="mb-2.5 flex items-center justify-center gap-1.5 text-xs font-medium text-slate-500">
                <Eye className="h-3.5 w-3.5" />
                Vista previa sin conexión a Firebase
              </p>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => handleDemo('conductor')}
                  className="flex items-center justify-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50 px-3 py-2.5 text-xs font-semibold text-blue-700 transition hover:bg-blue-100"
                >
                  <Truck className="h-4 w-4" />
                  Conductor
                </button>
                <button
                  type="button"
                  onClick={() => handleDemo('admin')}
                  className="flex items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-slate-100 px-3 py-2.5 text-xs font-semibold text-slate-800 transition hover:bg-slate-200"
                >
                  <ShieldCheck className="h-4 w-4" />
                  Admin
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

import { NavLink, useNavigate } from 'react-router-dom';
import {
  Archive,
  CheckCircle2,
  ClipboardCheck,
  LogOut,
  Package,
  ScanBarcode,
  ShieldCheck,
  Truck,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import OfflineBanner from './OfflineBanner';

const DRIVER_NAV = [
  { to: '/driver/salida', label: 'Salida', icon: ScanBarcode },
  { to: '/driver/entrega', label: 'Entrega', icon: Truck },
  { to: '/driver/cierre', label: 'Cierre', icon: ClipboardCheck },
];

const ADMIN_NAV = [
  { to: '/admin/forza', label: 'Panel Forza', icon: ShieldCheck },
  { to: '/admin/cuadre', label: 'Cuadre Diario', icon: CheckCircle2 },
  { to: '/admin/respaldo', label: 'Respaldo', icon: Archive },
];

export default function AppShell({ children }) {
  const { profile, isAdmin, demoMode, logout } = useAuth();
  const navigate = useNavigate();

  const navItems = isAdmin ? ADMIN_NAV : DRIVER_NAV;

  async function handleLogout() {
    await logout();
    navigate('/login', { replace: true });
  }

  return (
    <div className="flex min-h-full flex-col bg-slate-50 text-slate-900">
      <OfflineBanner />

      <header className="safe-top sticky top-0 z-30 border-b border-slate-800 bg-slate-900 text-white shadow-sm">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-blue-600">
              <Package className="h-4 w-4 text-white" />
            </div>
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold leading-tight">
                Paquetes JIT
              </p>
              <p className="truncate text-[11px] text-slate-300">
                {profile?.nombre || 'Usuario'} ·{' '}
                {isAdmin ? 'Administrador' : profile?.unidad || 'Conductor'}
                {demoMode ? ' (Demo)' : ''}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {isAdmin && (
              <nav className="hidden items-center gap-1 md:flex">
                {ADMIN_NAV.map(({ to, label, icon: Icon }) => (
                  <NavLink
                    key={to}
                    to={to}
                    className={({ isActive }) =>
                      `flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                        isActive
                          ? 'bg-blue-600 text-white'
                          : 'text-slate-200 hover:bg-slate-800'
                      }`
                    }
                  >
                    <Icon className="h-3.5 w-3.5" />
                    <span>{label}</span>
                  </NavLink>
                ))}
              </nav>
            )}

            <button
              type="button"
              onClick={handleLogout}
              title="Cerrar sesión"
              className="flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1.5 text-xs font-medium text-slate-200 transition hover:bg-slate-700 hover:text-white"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Salir</span>
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-6xl flex-1 px-4 pb-24 pt-5 md:pb-8">
        {demoMode && (
          <div className="mb-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs text-amber-900">
            Estás en <strong>modo vista previa</strong> sin conexión a Firebase. Para
            operación real, copia <code>.env.example</code> a <code>.env</code> y agrega
            tus credenciales.
          </div>
        )}
        {children}
      </main>

      <nav
        aria-label="Navegación principal"
        className={`safe-bottom fixed inset-x-0 bottom-0 z-30 border-t border-slate-200 bg-white/95 backdrop-blur ${
          isAdmin ? 'md:hidden' : ''
        }`}
      >
        <div className="mx-auto grid max-w-xl grid-cols-3">
          {navItems.map(({ to, label, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              className={({ isActive }) =>
                `flex flex-col items-center justify-center gap-1 py-2.5 text-[11px] font-semibold transition ${
                  isActive ? 'text-blue-600' : 'text-slate-500 hover:text-slate-800'
                }`
              }
            >
              <Icon className="h-5 w-5" />
              <span>{label}</span>
            </NavLink>
          ))}
        </div>
      </nav>
    </div>
  );
}

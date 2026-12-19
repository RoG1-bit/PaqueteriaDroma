import { useState } from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import {
  Archive,
  CheckCircle2,
  ClipboardCheck,
  LogOut,
  Package,
  RefreshCw,
  RotateCcw,
  ScanBarcode,
  ShieldCheck,
  Truck,
  Warehouse,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { resetDemoData } from '../services/demoStore';
import OfflineBanner from './OfflineBanner';

const DRIVER_NAV = [
  { to: '/driver/salida', label: 'Salida', icon: ScanBarcode },
  { to: '/driver/entrega', label: 'Entrega', icon: Truck },
  { to: '/driver/cierre', label: 'Cierre', icon: ClipboardCheck },
];

const ADMIN_NAV = [
  { to: '/admin/forza', label: 'Panel Forza', icon: ShieldCheck },
  { to: '/admin/custodia', label: 'Custodia', icon: Warehouse },
  { to: '/admin/cuadre', label: 'Cuadre Diario', icon: CheckCircle2 },
  { to: '/admin/respaldo', label: 'Respaldo', icon: Archive },
];

export default function AppShell({ children }) {
  const { profile, isAdmin, demoMode, logout, switchDemoRole } = useAuth();
  const navigate = useNavigate();
  const [resettingDemo, setResettingDemo] = useState(false);

  const navItems = isAdmin ? ADMIN_NAV : DRIVER_NAV;

  async function handleLogout() {
    await logout();
    navigate('/login', { replace: true });
  }

  function handleSwitchRole() {
    const nextRole = switchDemoRole();
    if (nextRole) {
      navigate(nextRole === 'admin' ? '/admin/forza' : '/driver/salida', {
        replace: true,
      });
    }
  }

  async function handleResetDemo() {
    setResettingDemo(true);
    try {
      await resetDemoData();
      window.location.reload();
    } catch (err) {
      console.error('Error reiniciando datos demo:', err);
      setResettingDemo(false);
    }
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

      <main className="mx-auto w-full max-w-6xl flex-1 px-4 pb-24 pt-3.5 md:pb-8">
        {demoMode && (
          <div className="mb-3 flex items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50/80 px-3 py-1.5 text-[11px] text-amber-900">
            <span className="font-semibold">Demo local</span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={handleSwitchRole}
                className="flex items-center gap-1 rounded-lg border border-amber-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-amber-950 transition hover:bg-amber-100"
              >
                <RefreshCw className="h-3 w-3" />
                {isAdmin ? 'Cambiar a Conductor' : 'Cambiar a Admin'}
              </button>
              <button
                type="button"
                disabled={resettingDemo}
                onClick={handleResetDemo}
                title="Reiniciar datos demo"
                className="flex items-center gap-1 rounded-lg border border-amber-300 bg-amber-100 px-2 py-1 text-[11px] font-semibold text-amber-950 transition hover:bg-amber-200 disabled:opacity-60"
              >
                <RotateCcw className={`h-3 w-3 ${resettingDemo ? 'animate-spin' : ''}`} />
                <span className="hidden sm:inline">Reiniciar</span>
              </button>
            </div>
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
        <div
          className={`mx-auto grid max-w-xl ${isAdmin ? 'grid-cols-4' : 'grid-cols-3'}`}
        >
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

import { lazy, Suspense } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import AppShell from './components/AppShell';
import { AuthProvider, useAuth } from './context/AuthContext';
import Login from './pages/Login';

const SalidaRuta = lazy(() => import('./pages/driver/SalidaRuta'));
const EntregaForza = lazy(() => import('./pages/driver/EntregaForza'));
const CierreRuta = lazy(() => import('./pages/driver/CierreRuta'));
const PanelForza = lazy(() => import('./pages/admin/PanelForza'));
const CustodiaBodega = lazy(() => import('./pages/admin/CustodiaBodega'));
const CuadreDiario = lazy(() => import('./pages/admin/CuadreDiario'));
const Respaldo = lazy(() => import('./pages/admin/Respaldo'));

function LoadingScreen({ label = 'Cargando...' }) {
  return (
    <div className="flex min-h-[240px] items-center justify-center text-sm font-medium text-slate-500">
      {label}
    </div>
  );
}

function ProtectedRoute({ children, allowRoles }) {
  const { user, role, loading } = useAuth();

  if (loading) {
    return <LoadingScreen label="Verificando sesión..." />;
  }
  if (!user) {
    return <Navigate to="/login" replace />;
  }
  if (allowRoles && !allowRoles.includes(role)) {
    return (
      <Navigate to={role === 'admin' ? '/admin/forza' : '/driver/salida'} replace />
    );
  }
  return <AppShell>{children}</AppShell>;
}

function HomeRedirect() {
  const { user, role, loading } = useAuth();
  if (loading) return <LoadingScreen label="Verificando sesión..." />;
  if (!user) return <Navigate to="/login" replace />;
  return <Navigate to={role === 'admin' ? '/admin/forza' : '/driver/salida'} replace />;
}

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Suspense fallback={<LoadingScreen />}>
          <Routes>
            <Route path="/login" element={<Login />} />
            <Route path="/" element={<HomeRedirect />} />

            {/* Rutas Conductor */}
            <Route
              path="/driver/salida"
              element={
                <ProtectedRoute allowRoles={['conductor', 'admin']}>
                  <SalidaRuta />
                </ProtectedRoute>
              }
            />
            <Route
              path="/driver/entrega"
              element={
                <ProtectedRoute allowRoles={['conductor', 'admin']}>
                  <EntregaForza />
                </ProtectedRoute>
              }
            />
            <Route
              path="/driver/cierre"
              element={
                <ProtectedRoute allowRoles={['conductor', 'admin']}>
                  <CierreRuta />
                </ProtectedRoute>
              }
            />

            {/* Rutas Administrador */}
            <Route
              path="/admin/forza"
              element={
                <ProtectedRoute allowRoles={['admin']}>
                  <PanelForza />
                </ProtectedRoute>
              }
            />
            <Route
              path="/admin/custodia"
              element={
                <ProtectedRoute allowRoles={['admin']}>
                  <CustodiaBodega />
                </ProtectedRoute>
              }
            />
            <Route
              path="/admin/cuadre"
              element={
                <ProtectedRoute allowRoles={['admin']}>
                  <CuadreDiario />
                </ProtectedRoute>
              }
            />
            <Route
              path="/admin/respaldo"
              element={
                <ProtectedRoute allowRoles={['admin']}>
                  <Respaldo />
                </ProtectedRoute>
              }
            />

            <Route path="*" element={<HomeRedirect />} />
          </Routes>
        </Suspense>
      </BrowserRouter>
    </AuthProvider>
  );
}

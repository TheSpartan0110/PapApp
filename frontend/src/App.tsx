import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import { Layout } from './components/Layout';
import { LoginPage } from './pages/LoginPage';
import { DashboardPage } from './pages/DashboardPage';
import { TercerosPage } from './pages/TercerosPage';
import { ProductosPage } from './pages/ProductosPage';
import { InicializacionPage } from './pages/InicializacionPage';
import { ConfiguracionPage } from './pages/ConfiguracionPage';
import { ViajesPage } from './pages/ViajesPage';
import { InventarioPage } from './pages/InventarioPage';
import { VentasCuadernoPage } from './pages/VentasCuadernoPage';
import { TesoreriaPage } from './pages/TesoreriaPage';
import { CajaPage } from './pages/CajaPage';
import { BalancePygPage } from './pages/BalancePygPage';
import { ReportesPage } from './pages/ReportesPage';
import { AuditoriaPage } from './pages/AuditoriaPage';

function PrivateRoute({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth();
  if (loading) return <div className="min-h-screen flex items-center justify-center text-sm">Cargando PapApp...</div>;
  if (!user) return <Navigate to="/login" replace />;
  return <Layout>{children}</Layout>;
}

export function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/" element={<PrivateRoute><DashboardPage /></PrivateRoute>} />
          <Route path="/ventas" element={<PrivateRoute><VentasCuadernoPage /></PrivateRoute>} />
          <Route path="/viajes" element={<PrivateRoute><ViajesPage /></PrivateRoute>} />
          <Route path="/inventario" element={<PrivateRoute><InventarioPage /></PrivateRoute>} />
          <Route path="/tesoreria" element={<PrivateRoute><TesoreriaPage /></PrivateRoute>} />
          <Route path="/caja" element={<PrivateRoute><CajaPage /></PrivateRoute>} />
          <Route path="/balance" element={<PrivateRoute><BalancePygPage /></PrivateRoute>} />
          <Route path="/reportes" element={<PrivateRoute><ReportesPage /></PrivateRoute>} />
          <Route path="/terceros" element={<PrivateRoute><TercerosPage /></PrivateRoute>} />
          <Route path="/productos" element={<PrivateRoute><ProductosPage /></PrivateRoute>} />
          <Route path="/inicializacion" element={<PrivateRoute><InicializacionPage /></PrivateRoute>} />
          <Route path="/auditoria" element={<PrivateRoute><AuditoriaPage /></PrivateRoute>} />
          <Route path="/configuracion" element={<PrivateRoute><ConfiguracionPage /></PrivateRoute>} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}

export default App;

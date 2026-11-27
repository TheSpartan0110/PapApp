import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { Layout } from './components/Layout';
import { AuthProvider, useAuth } from './context/AuthContext';
import { AuditoriaPage } from './pages/AuditoriaPage';
import { CajaPage } from './pages/CajaPage';
import { CarteraPage } from './pages/CarteraPage';
import { ClientesPage } from './pages/ClientesPage';
import { ComprasPage } from './pages/ComprasPage';
import { ConfiguracionPage } from './pages/ConfiguracionPage';
import { DashboardPage } from './pages/DashboardPage';
import { InventarioPage } from './pages/InventarioPage';
import { LoginPage } from './pages/LoginPage';
import { PrestamosPage } from './pages/PrestamosPage';
import { ProductosPage } from './pages/ProductosPage';
import { ProveedoresPage } from './pages/ProveedoresPage';
import { VentasPage } from './pages/VentasPage';

function RutasProtegidas() {
  const { usuario, cargando } = useAuth();

  if (cargando) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 text-sm text-slate-600">
        Verificando sesión local...
      </div>
    );
  }

  if (!usuario) {
    return <LoginPage />;
  }

  return (
    <Routes>
      <Route element={<Layout />}>
        <Route path="/" element={<DashboardPage />} />
        <Route path="/ventas" element={<VentasPage />} />
        <Route path="/cartera" element={<CarteraPage />} />
        <Route path="/caja" element={<CajaPage />} />
        <Route path="/prestamos" element={<PrestamosPage />} />
        <Route path="/compras" element={<ComprasPage />} />
        <Route path="/inventario" element={<InventarioPage />} />
        <Route path="/productos" element={<ProductosPage />} />
        <Route path="/clientes" element={<ClientesPage />} />
        <Route path="/proveedores" element={<ProveedoresPage />} />
        <Route path="/auditoria" element={<AuditoriaPage />} />
        <Route path="/configuracion" element={<ConfiguracionPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  );
}

export function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <RutasProtegidas />
      </BrowserRouter>
    </AuthProvider>
  );
}

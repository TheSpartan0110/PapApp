import React, { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  LayoutDashboard,
  Truck,
  Package,
  ShoppingCart,
  Wallet,
  Scale,
  Users,
  Settings,
  Rocket,
  LogOut,
  Menu,
  X,
  Calendar,
  Landmark,
  FileSpreadsheet,
  ShieldCheck,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';

const NAV_ITEMS = [
  { to: '/', label: 'Inicio', icon: LayoutDashboard },
  { to: '/ventas', label: 'Ventas / Cuaderno', icon: ShoppingCart },
  { to: '/viajes', label: 'Viajes y Compras', icon: Truck },
  { to: '/inventario', label: 'Inventario / Fotos', icon: Package },
  { to: '/tesoreria', label: 'Tesorería / Préstamos', icon: Wallet },
  { to: '/caja', label: 'Caja y Cierres', icon: Landmark },
  { to: '/balance', label: 'Balance / PYG', icon: Scale },
  { to: '/reportes', label: 'Reportes / Cartera', icon: FileSpreadsheet },
  { to: '/terceros', label: 'Terceros 360°', icon: Users },
  { to: '/productos', label: 'Catálogo Papa', icon: Package },
  { to: '/inicializacion', label: 'Inicializar Negocio', icon: Rocket },
  { to: '/auditoria', label: 'Auditoría', icon: ShieldCheck },
  { to: '/configuracion', label: 'Configuración / IA', icon: Settings },
];

export function Layout({ children }: { children: React.ReactNode }) {
  const { user, logout, fechaOperativa, setFechaOperativa, modoMiles, setModoMiles } = useAuth();
  const location = useLocation();
  const [menuOpen, setMenuOpen] = useState(false);

  return (
    <div className="min-h-screen flex flex-col md:flex-row bg-slate-50">
      <aside
        className={`${
          menuOpen ? 'fixed inset-0 z-40 flex' : 'hidden'
        } md:flex md:w-60 md:flex-col md:fixed md:inset-y-0 bg-slate-900 text-slate-100`}
      >
        <div className="flex items-center justify-between px-4 py-4 border-b border-slate-800">
          <div>
            <span className="text-lg font-bold text-amber-400">🥔 PapApp v2.1</span>
            <p className="text-xs text-slate-400">Bodega & Contabilidad</p>
          </div>
          <button onClick={() => setMenuOpen(false)} className="md:hidden text-slate-400">
            <X size={20} />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto py-3 px-2 space-y-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = location.pathname === item.to;
            return (
              <Link
                key={item.to}
                to={item.to}
                onClick={() => setMenuOpen(false)}
                className={`flex items-center gap-2.5 px-3 py-2 rounded-md text-sm font-medium transition ${
                  active
                    ? 'bg-amber-500 text-slate-950'
                    : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                }`}
              >
                <Icon size={17} />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>

        <div className="p-3 border-t border-slate-800 text-xs">
          <div className="font-medium text-slate-200">{user?.nombre}</div>
          <div className="text-slate-400 mb-2">@{user?.username}</div>
          <button
            onClick={logout}
            className="w-full flex items-center justify-center gap-1.5 py-1.5 bg-slate-800 hover:bg-red-600 rounded text-slate-200 transition"
          >
            <LogOut size={14} /> Cerrar sesión
          </button>
        </div>
      </aside>

      <div className="flex-1 md:pl-60 flex flex-col min-w-0">
        <header className="sticky top-0 z-20 bg-white border-b border-slate-200 px-4 py-2.5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <button
              onClick={() => setMenuOpen(true)}
              className="md:hidden p-1.5 rounded bg-slate-100 text-slate-700"
            >
              <Menu size={20} />
            </button>
            <div className="flex items-center gap-1.5 text-sm">
              <Calendar size={16} className="text-amber-600" />
              <span className="font-medium text-slate-600 hidden sm:inline">Fecha Operativa:</span>
              <input
                type="date"
                value={fechaOperativa}
                onChange={(e) => setFechaOperativa(e.target.value)}
                className="font-semibold text-slate-800 bg-amber-50 border-amber-300"
              />
            </div>
          </div>

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setModoMiles(!modoMiles)}
              className={`px-3 py-1 rounded-full text-xs font-bold border transition ${
                modoMiles
                  ? 'bg-amber-100 text-amber-900 border-amber-400'
                  : 'bg-slate-100 text-slate-600 border-slate-300'
              }`}
              title="Al activar, digitar 140 se interpreta como $140.000"
            >
              Modo Miles (×1.000): {modoMiles ? 'ON' : 'OFF'}
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 md:p-6 max-w-7xl w-full mx-auto">{children}</main>
      </div>
    </div>
  );
}

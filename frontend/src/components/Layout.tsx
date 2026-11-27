import { useState } from 'react';
import { NavLink, Outlet } from 'react-router-dom';
import {
  Banknote,
  Boxes,
  HandCoins,
  History,
  Layers,
  LayoutDashboard,
  LogOut,
  Menu,
  Settings,
  ShoppingBag,
  ShoppingCart,
  Truck,
  Users,
  Wallet,
  WifiOff,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';

const ITEMS_ACTIVOS = [
  { to: '/', label: 'Resumen General', icon: LayoutDashboard, end: true },
  { to: '/ventas', label: 'Ventas y Devoluciones', icon: ShoppingBag },
  { to: '/cartera', label: 'Cartera y Pagos (RC/CE)', icon: Banknote },
  { to: '/caja', label: 'Caja, Gastos y Cierre CC', icon: Wallet },
  { to: '/prestamos', label: 'Préstamos y Créditos', icon: HandCoins },
  { to: '/compras', label: 'Compras (Costo Integral)', icon: ShoppingCart },
  { to: '/inventario', label: 'Kardex y Clasificación', icon: Layers },
  { to: '/productos', label: 'Catálogo Productos', icon: Boxes },
  { to: '/clientes', label: 'Clientes y Riesgo', icon: Users },
  { to: '/proveedores', label: 'Proveedores', icon: Truck },
  { to: '/auditoria', label: 'Auditoría Inmutable', icon: History },
  { to: '/configuracion', label: 'Configuración y Backups', icon: Settings },
];

export function Layout() {
  const { usuario, logout } = useAuth();
  const [menuMovilAbierto, setMenuMovilAbierto] = useState(false);

  const renderLinks = (onNavigate?: () => void) => (
    <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-4">
      <div className="px-3 pb-2 text-xs font-semibold uppercase tracking-wider text-slate-400">
        Módulos Activos (Fases 1–4)
      </div>
      {ITEMS_ACTIVOS.map((item) => {
        const Icon = item.icon;
        return (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.end}
            onClick={onNavigate}
            className={({ isActive }) =>
              `flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
                isActive
                  ? 'bg-amber-500 text-slate-950 shadow-sm'
                  : 'text-slate-300 hover:bg-slate-800 hover:text-white'
              }`
            }
          >
            <Icon className="h-5 w-5 shrink-0" />
            <span>{item.label}</span>
          </NavLink>
        );
      })}

      <div className="pt-5 px-3 pb-2 text-xs font-semibold uppercase tracking-wider text-slate-500">
        Próxima Fase (5)
      </div>
      <div className="space-y-1 px-3 text-xs text-slate-400">
        <div className="rounded-md bg-slate-800/60 px-2.5 py-1.5">
          Fase 5: Reportes, Utilidad Bruta/Neta, 6 PDFs y Exportación SIGO
        </div>
      </div>
    </nav>
  );

  return (
    <div className="flex min-h-screen bg-slate-50">
      {/* Barra lateral escritorio */}
      <aside className="hidden w-64 shrink-0 flex-col bg-slate-900 text-white lg:flex">
        <div className="flex items-center justify-between border-b border-slate-800 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-amber-500 text-lg font-bold text-slate-950">
              🥔
            </span>
            <div>
              <h1 className="text-base font-bold leading-tight text-white">PapApp</h1>
              <span className="text-xs text-amber-400">LAN 100% Offline • v1.4</span>
            </div>
          </div>
        </div>

        {renderLinks()}

        <div className="border-t border-slate-800 p-4">
          <div className="mb-3 flex items-center justify-between text-xs text-slate-400">
            <span className="truncate font-medium text-slate-200">{usuario?.nombre}</span>
            <span className="rounded bg-slate-800 px-2 py-0.5 text-[11px] text-amber-400">
              @{usuario?.username}
            </span>
          </div>
          <button
            type="button"
            onClick={logout}
            className="flex w-full items-center justify-center gap-2 rounded-lg border border-slate-700 bg-slate-800/80 px-3 py-2 text-xs font-medium text-slate-200 hover:bg-red-600 hover:border-red-600 hover:text-white transition-colors"
          >
            <LogOut className="h-4 w-4" />
            Cerrar Sesión
          </button>
        </div>
      </aside>

      {/* Drawer móvil/tablet */}
      {menuMovilAbierto && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-900/60"
            onClick={() => setMenuMovilAbierto(false)}
          />
          <aside className="relative z-10 flex w-72 flex-col bg-slate-900 text-white shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-800 px-4 py-4">
              <span className="font-bold text-amber-400">🥔 PapApp v1.4</span>
              <button
                type="button"
                onClick={() => setMenuMovilAbierto(false)}
                className="rounded-lg p-1 text-slate-300 hover:bg-slate-800"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            {renderLinks(() => setMenuMovilAbierto(false))}
          </aside>
        </div>
      )}

      {/* Contenido principal */}
      <div className="flex flex-1 flex-col min-w-0">
        <header className="sticky top-0 z-30 flex items-center justify-between border-b border-slate-200 bg-white px-4 py-3 shadow-sm lg:px-8">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMenuMovilAbierto(true)}
              className="rounded-lg border border-slate-200 p-2 text-slate-700 hover:bg-slate-100 lg:hidden"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="flex items-center gap-2 text-xs text-slate-600">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-1 font-medium text-emerald-700 border border-emerald-200">
                <WifiOff className="h-3.5 w-3.5" />
                Modo Local LAN Activo
              </span>
              <span className="hidden sm:inline text-slate-400">|</span>
              <span className="hidden sm:inline font-medium text-slate-600">
                Zona Horaria: America/Bogota
              </span>
            </div>
          </div>

          <div className="flex items-center gap-3 lg:hidden">
            <span className="text-xs font-medium text-slate-700">@{usuario?.username}</span>
            <button
              type="button"
              onClick={logout}
              className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-red-50 hover:text-red-600"
              title="Cerrar sesión"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto">
          <Outlet />
        </main>
      </div>
    </div>
  );
}

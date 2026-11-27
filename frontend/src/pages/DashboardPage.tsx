import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Banknote,
  Boxes,
  DatabaseBackup,
  History,
  ShoppingBag,
  Truck,
  Wallet,
} from 'lucide-react';
import { apiRequest } from '../api/client';
import { ResumenDashboard } from '../types/api';
import { formatBultos, formatCOP, formatFechaHora } from '../utils/format';

export function DashboardPage() {
  const [resumen, setResumen] = useState<ResumenDashboard | null>(null);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    apiRequest<ResumenDashboard>('/api/resumen')
      .then(setResumen)
      .catch((err) => setError(err instanceof Error ? err.message : 'Error cargando resumen'))
      .finally(() => setCargando(false));
  }, []);

  if (cargando) {
    return <div className="text-sm text-slate-500">Cargando resumen operativo...</div>;
  }

  if (error || !resumen) {
    return (
      <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700">
        {error || 'No fue posible obtener el resumen.'}
      </div>
    );
  }

  const { metricas, sesionCajaActual } = resumen;

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-center">
        <div>
          <h2 className="text-2xl font-bold text-slate-900">{resumen.negocio}</h2>
          <p className="text-sm text-slate-600">
            Panel de Control — Fase 4 Activa (Caja y Cierre CC, Gastos, Préstamos, Ventas, Cartera e
            Inventario)
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link
            to="/ventas"
            className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800 transition-colors"
          >
            <ShoppingBag className="h-4 w-4" />
            Transcribir Ventas (FV)
          </Link>
          <Link
            to="/configuracion?tab=backups"
            className="inline-flex items-center gap-2 rounded-lg bg-amber-500 px-4 py-2 text-sm font-semibold text-slate-950 hover:bg-amber-400 transition-colors"
          >
            <DatabaseBackup className="h-4 w-4" />
            Respaldos ({metricas.totalBackups})
          </Link>
        </div>
      </div>

      {/* Tarjetas KPI */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Link
          to="/caja"
          className={`rounded-xl border p-5 shadow-sm transition-colors ${
            sesionCajaActual
              ? 'border-emerald-200 bg-white hover:border-emerald-400'
              : 'border-amber-300 bg-amber-50/60 hover:border-amber-500'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-sm font-medium text-slate-600">Sesión de Caja</span>
            <Wallet
              className={`h-5 w-5 ${sesionCajaActual ? 'text-emerald-600' : 'text-amber-600'}`}
            />
          </div>
          {sesionCajaActual ? (
            <>
              <div className="mt-2 text-xl font-bold tabular-nums text-slate-900">
                {formatCOP(
                  sesionCajaActual.saldoEsperadoEfectivo +
                    sesionCajaActual.saldoEsperadoTransferencia,
                )}
              </div>
              <div className="mt-2 text-xs text-slate-600">
                Ventas: <strong>{formatCOP(metricas.ventasJornadaActual)}</strong> • Gastos:{' '}
                <strong className="text-red-700">
                  {formatCOP(metricas.gastosOperativosJornada)}
                </strong>
              </div>
            </>
          ) : (
            <>
              <div className="mt-2 text-lg font-bold text-amber-800">Sin Jornada Abierta</div>
              <div className="mt-2 text-xs text-amber-700">Abrir sesión del día →</div>
            </>
          )}
        </Link>

        <Link
          to="/cartera?tab=clientes"
          className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm hover:border-amber-400 transition-colors"
        >
          <div className="flex items-center justify-between">
            <span className="text-sm font-medium text-slate-600">Cartera por Cobrar</span>
            <Banknote className="h-5 w-5 text-blue-600" />
          </div>
          <div className="mt-2 text-xl font-bold tabular-nums text-slate-900">
            {formatCOP(metricas.totalPorCobrarClientes)}
          </div>
          <div className="mt-2 text-xs text-slate-500">
            Vencida:{' '}
            <strong
              className={metricas.totalCarteraVencida > 0 ? 'text-red-600' : 'text-emerald-700'}
            >
              {formatCOP(metricas.totalCarteraVencida)}
            </strong>
          </div>
        </Link>

        <Link
          to="/inventario"
          className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm hover:border-amber-400 transition-colors"
        >
          <div className="flex items-center justify-between">
            <span className="text-sm font-medium text-slate-600">Inventario Valorizado</span>
            <Boxes className="h-5 w-5 text-amber-600" />
          </div>
          <div className="mt-2 text-xl font-bold tabular-nums text-slate-900">
            {formatCOP(metricas.valorTotalInventario)}
          </div>
          <div className="mt-2 text-xs text-slate-500">
            {formatBultos(metricas.totalBultosInventario)} bultos en {metricas.productosActivos}{' '}
            productos
          </div>
        </Link>

        <Link
          to="/cartera?tab=proveedores"
          className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm hover:border-amber-400 transition-colors"
        >
          <div className="flex items-center justify-between">
            <span className="text-sm font-medium text-slate-600">Cuentas por Pagar Prov.</span>
            <Truck className="h-5 w-5 text-emerald-600" />
          </div>
          <div className="mt-2 text-xl font-bold tabular-nums text-slate-900">
            {formatCOP(metricas.totalPorPagarProveedores)}
          </div>
          <div className="mt-2 text-xs text-slate-500">
            Préstamos por pagar:{' '}
            <strong>{formatCOP(metricas.totalPrestamosPorPagar)}</strong> • Por cobrar:{' '}
            <strong>{formatCOP(metricas.totalPrestamosPorCobrar)}</strong>
          </div>
        </Link>
      </div>

      {/* Actividad reciente en Auditoría */}
      <div className="rounded-xl border border-slate-200 bg-white shadow-sm">
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <div className="flex items-center gap-2">
            <History className="h-5 w-5 text-slate-600" />
            <h3 className="text-base font-semibold text-slate-900">
              Actividad Reciente en Auditoría
            </h3>
          </div>
          <Link to="/auditoria" className="text-xs font-semibold text-amber-700 hover:underline">
            Ver bitácora completa →
          </Link>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 text-xs uppercase text-slate-500">
              <tr>
                <th className="px-6 py-3">Fecha y Hora</th>
                <th className="px-6 py-3">Usuario</th>
                <th className="px-6 py-3">Acción</th>
                <th className="px-6 py-3">Entidad</th>
                <th className="px-6 py-3">Motivo / Detalle</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {resumen.ultimasAuditorias.map((item) => (
                <tr key={item.id} className="hover:bg-slate-50/80">
                  <td className="px-6 py-3 whitespace-nowrap tabular-nums text-slate-600">
                    {formatFechaHora(item.fechaHora)}
                  </td>
                  <td className="px-6 py-3 font-medium text-slate-900">
                    {item.usuario ? `@${item.usuario.username}` : 'Sistema'}
                  </td>
                  <td className="px-6 py-3">
                    <span className="rounded-md bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700">
                      {item.accion}
                    </span>
                  </td>
                  <td className="px-6 py-3 text-slate-700">{item.entidad}</td>
                  <td className="px-6 py-3 text-slate-600">{item.motivo || '—'}</td>
                </tr>
              ))}
              {resumen.ultimasAuditorias.length === 0 && (
                <tr>
                  <td colSpan={5} className="px-6 py-6 text-center text-slate-500">
                    No hay eventos registrados todavía.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

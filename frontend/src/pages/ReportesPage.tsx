import { useEffect, useState } from 'react';
import { apiFetch, downloadFile, formatCOP } from '../api/client';

const EXPORTABLES = [
  { key: 'inventario', label: 'Inventario Valorizado (Bultos + Kg)' },
  { key: 'kardex', label: 'Kardex Físico de Bultos' },
  { key: 'viajes', label: 'Viajes y Merma de Lavado' },
  { key: 'ventas', label: 'Ventas y Cuaderno' },
  { key: 'cartera', label: 'Cartera Vencida por Edades' },
  { key: 'cxp', label: 'Cuentas por Pagar (Proveedores / Lavaderos)' },
  { key: 'caja', label: 'Libro Diario de Caja (Arrastre)' },
  { key: 'gastos', label: 'Gastos Operativos Detallados' },
  { key: 'prestamos', label: 'Préstamos Activos' },
  { key: 'terceros', label: 'Maestro 360° de Terceros' },
];

export function ReportesPage() {
  const [cartera, setCartera] = useState<{
    resumen: { alDia: string; d1a15: string; d16a30: string; mas30: string; total: string };
    items: Array<{ id: number; consecutivo: string; fechaOperativa: string; saldoPendiente: string; diasMora: number; rango: string; cliente: { nombre: string; nivelRiesgo: string } }>;
  } | null>(null);
  const [gastos, setGastos] = useState<{ total: string; items: Array<{ subcategoria: string; monto: string }> } | null>(null);

  useEffect(() => {
    apiFetch<typeof cartera>('/reportes/cartera-edades').then(setCartera);
    apiFetch<typeof gastos>('/reportes/gastos-por-categoria').then(setGastos);
  }, []);

  return (
    <div className="space-y-6">
      <h1 className="text-xl font-bold text-slate-900">Reportes, Cartera por Edades y Exportación Offline</h1>

      <div className="bg-white p-4 rounded-lg border border-slate-200 space-y-3">
        <h2 className="font-bold text-sm text-slate-800">Centro de Exportación 1-Clic (Excel .xlsx / CSV)</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
          {EXPORTABLES.map((ex) => (
            <div key={ex.key} className="p-2.5 border rounded flex items-center justify-between gap-2 bg-slate-50">
              <span className="text-xs font-medium text-slate-800">{ex.label}</span>
              <div className="flex gap-1">
                <button onClick={() => downloadFile(`/reportes/exportar/${ex.key}?formato=xlsx`, `papapp_${ex.key}.xlsx`)} className="px-2 py-1 bg-emerald-600 text-white text-[11px] font-bold rounded">
                  .xlsx
                </button>
                <button onClick={() => downloadFile(`/reportes/exportar/${ex.key}?formato=csv`, `papapp_${ex.key}.csv`)} className="px-2 py-1 bg-slate-700 text-white text-[11px] font-bold rounded">
                  .csv
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>

      {cartera && (
        <div className="bg-white p-4 rounded-lg border border-slate-200 space-y-4">
          <h2 className="font-bold text-sm text-slate-800">Edades de Cartera (CxC Clientes)</h2>
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 text-sm">
            <div className="p-2.5 bg-emerald-50 rounded border"><div className="text-xs text-emerald-700">Al día</div><div className="font-bold">{formatCOP(cartera.resumen.alDia)}</div></div>
            <div className="p-2.5 bg-amber-50 rounded border"><div className="text-xs text-amber-700">1–15 días</div><div className="font-bold">{formatCOP(cartera.resumen.d1a15)}</div></div>
            <div className="p-2.5 bg-orange-50 rounded border"><div className="text-xs text-orange-700">16–30 días</div><div className="font-bold">{formatCOP(cartera.resumen.d16a30)}</div></div>
            <div className="p-2.5 bg-rose-50 rounded border"><div className="text-xs text-rose-700">&gt; 30 días</div><div className="font-bold">{formatCOP(cartera.resumen.mas30)}</div></div>
            <div className="p-2.5 bg-slate-100 rounded border"><div className="text-xs text-slate-600">Total Cartera</div><div className="font-bold">{formatCOP(cartera.resumen.total)}</div></div>
          </div>

          <div className="overflow-x-auto max-h-72 overflow-y-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-100 uppercase text-slate-600 sticky top-0">
                <tr>
                  <th className="p-2">Factura</th>
                  <th className="p-2">Fecha</th>
                  <th className="p-2">Cliente</th>
                  <th className="p-2">Rango</th>
                  <th className="p-2 text-right">Saldo</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {cartera.items.map((it) => (
                  <tr key={it.id}>
                    <td className="p-2 font-mono font-bold">{it.consecutivo}</td>
                    <td className="p-2">{it.fechaOperativa}</td>
                    <td className="p-2">{it.cliente.nombre}</td>
                    <td className="p-2">{it.rango} ({it.diasMora}d)</td>
                    <td className="p-2 text-right font-mono font-bold">{formatCOP(it.saldoPendiente)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {gastos && (
        <div className="bg-white p-4 rounded-lg border border-slate-200 space-y-2">
          <div className="flex justify-between items-center">
            <h2 className="font-bold text-sm text-slate-800">Gastos Operativos por Categoría</h2>
            <span className="font-bold text-sm text-rose-700">Total: {formatCOP(gastos.total)}</span>
          </div>
          <div className="divide-y text-sm">
            {gastos.items.map((g) => (
              <div key={g.subcategoria} className="py-1.5 flex justify-between">
                <span>{g.subcategoria}</span>
                <strong className="font-mono">{formatCOP(g.monto)}</strong>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

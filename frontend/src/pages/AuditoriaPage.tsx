import { useEffect, useState } from 'react';
import { apiFetch } from '../api/client';

interface AuditoriaRow {
  id: number;
  fechaHora: string;
  entidad: string;
  entidadId: string;
  accion: string;
  motivo: string | null;
  ipOrigen: string | null;
  usuario: { username: string; nombre: string } | null;
}

export function AuditoriaPage() {
  const [items, setItems] = useState<AuditoriaRow[]>([]);
  const [entidad, setEntidad] = useState('');

  useEffect(() => {
    const qs = entidad ? `?entidad=${encodeURIComponent(entidad)}` : '';
    apiFetch<{ items: AuditoriaRow[] }>(`/auditoria${qs}`).then((r) => setItems(r.items));
  }, [entidad]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap justify-between items-center gap-3">
        <h1 className="text-xl font-bold text-slate-900">Bitácora de Auditoría Inmutable</h1>
        <select value={entidad} onChange={(e) => setEntidad(e.target.value)}>
          <option value="">Todas las entidades</option>
          <option value="Venta">Venta</option>
          <option value="LiquidacionViaje">LiquidacionViaje</option>
          <option value="ObligacionCompra">ObligacionCompra</option>
          <option value="JornadaCaja">JornadaCaja</option>
          <option value="AbonoCliente">AbonoCliente</option>
          <option value="PagoTercero">PagoTercero</option>
          <option value="CruceCuentasTercero">CruceCuentasTercero</option>
          <option value="ReclasificacionInventario">ReclasificacionInventario</option>
          <option value="FotoInventario">FotoInventario</option>
          <option value="CorteGanancia">CorteGanancia</option>
          <option value="Configuracion">Configuracion</option>
        </select>
      </div>

      <div className="bg-white rounded-lg border border-slate-200 overflow-x-auto">
        <table className="w-full text-xs text-left">
          <thead className="bg-slate-100 uppercase text-slate-600">
            <tr>
              <th className="p-2.5">Fecha/Hora</th>
              <th className="p-2.5">Usuario</th>
              <th className="p-2.5">Entidad</th>
              <th className="p-2.5">ID</th>
              <th className="p-2.5">Acción</th>
              <th className="p-2.5">Motivo</th>
              <th className="p-2.5">IP</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {items.map((a) => (
              <tr key={a.id}>
                <td className="p-2 font-mono">{new Date(a.fechaHora).toLocaleString('es-CO')}</td>
                <td className="p-2 font-medium">{a.usuario?.username ?? '-'}</td>
                <td className="p-2">{a.entidad}</td>
                <td className="p-2 font-mono">{a.entidadId}</td>
                <td className="p-2 font-bold text-slate-800">{a.accion}</td>
                <td className="p-2 text-slate-600">{a.motivo ?? '-'}</td>
                <td className="p-2 font-mono text-slate-500">{a.ipOrigen ?? '-'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

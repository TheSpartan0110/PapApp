import React, { useEffect, useState } from 'react';
import { apiFetch, downloadFile, formatCOP } from '../api/client';
import { useAuth } from '../context/AuthContext';

interface Producto {
  id: number;
  codigo: string;
  nombre: string;
  stockBultos: string;
  valorUnitarioVigente: string;
}

export function InventarioPage() {
  const { fechaOperativa } = useAuth();
  const [productos, setProductos] = useState<Producto[]>([]);
  const [deltas, setDeltas] = useState<Record<number, string>>({});
  const [motivo, setMotivo] = useState('');
  const [fotos, setFotos] = useState<Array<{ id: number; fechaOperativa: string; totalBultos: string; valorTotalInventario: string }>>([]);
  const [msg, setMsg] = useState('');

  const load = () => {
    apiFetch<{ items: Producto[] }>('/productos').then((r) => setProductos(r.items));
    apiFetch<{ items: typeof fotos }>('/inventario/fotos').then((r) => setFotos(r.items));
  };

  useEffect(() => { load(); }, []);

  const guardarReclasificacion = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg('');
    try {
      const detalles = Object.entries(deltas)
        .filter(([, val]) => Number(val) !== 0 && val.trim() !== '')
        .map(([pid, val]) => ({ productoId: Number(pid), deltaBultos: Number(val) }));
      if (detalles.length === 0) return;

      const res = await apiFetch<{ item: { consecutivo: string; tipoResultado: string } }>('/inventario/reclasificaciones', {
        method: 'POST',
        body: JSON.stringify({ fechaOperativa, motivo: motivo || undefined, detalles }),
      });
      setDeltas({});
      setMotivo('');
      setMsg(`Movimiento ${res.item.consecutivo} (${res.item.tipoResultado}) aplicado.`);
      load();
    } catch (err) {
      setMsg((err as Error).message);
    }
  };

  const tomarFoto = async () => {
    setMsg('');
    try {
      await apiFetch('/inventario/fotos', {
        method: 'POST',
        body: JSON.stringify({ fechaOperativa }),
      });
      setMsg(`Foto valorizada del ${fechaOperativa} guardada.`);
      load();
    } catch (err) {
      setMsg((err as Error).message);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap justify-between items-center gap-3">
        <h1 className="text-xl font-bold text-slate-900">Inventario, Reclasificación (+/-) y Fotos</h1>
        <div className="flex gap-2">
          <button
            onClick={() => downloadFile('/reportes/exportar/inventario?formato=xlsx', 'inventario.xlsx')}
            className="px-3 py-1.5 bg-slate-800 text-white text-xs font-bold rounded"
          >
            Exportar Excel
          </button>
          <button
            onClick={tomarFoto}
            className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold rounded"
          >
            Tomar Foto Valorizada ({fechaOperativa})
          </button>
        </div>
      </div>

      {msg && <div className="p-2.5 bg-amber-50 border border-amber-300 rounded text-sm">{msg}</div>}

      <form onSubmit={guardarReclasificacion} className="bg-white p-4 rounded-lg border border-slate-200 space-y-3">
        <div className="flex flex-wrap justify-between items-center gap-2">
          <h2 className="font-bold text-sm text-slate-800">Grilla Rápida de Reclasificación / Merma (+/-)</h2>
          <input
            placeholder="Motivo (obligatorio si hay merma/ajuste != 0)"
            value={motivo}
            onChange={(e) => setMotivo(e.target.value)}
            className="w-80"
          />
        </div>

        <div className="max-h-96 overflow-y-auto border rounded">
          <table className="w-full text-sm">
            <thead className="bg-slate-100 text-xs uppercase text-slate-600 sticky top-0">
              <tr>
                <th className="p-2 text-left">Código / Producto</th>
                <th className="p-2 text-right">Stock Actual</th>
                <th className="p-2 text-right">Valor/Bulto</th>
                <th className="p-2 w-32 text-center">Ajuste (+/-)</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {productos.map((p) => (
                <tr key={p.id}>
                  <td className="p-1.5">{p.codigo} - {p.nombre}</td>
                  <td className="p-1.5 text-right font-mono font-bold">{p.stockBultos}</td>
                  <td className="p-1.5 text-right font-mono">{formatCOP(p.valorUnitarioVigente)}</td>
                  <td className="p-1.5">
                    <input
                      type="number"
                      step="0.01"
                      placeholder="0.00"
                      value={deltas[p.id] ?? ''}
                      onChange={(e) => setDeltas({ ...deltas, [p.id]: e.target.value })}
                      className="w-full text-center"
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <button type="submit" className="px-4 py-2 bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold rounded text-sm">
          Aplicar Reclasificación / Merma
        </button>
      </form>

      <div className="bg-white p-4 rounded-lg border border-slate-200">
        <h2 className="font-bold text-sm text-slate-800 mb-2">Historial de Fotos de Valoración</h2>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-sm">
          {fotos.map((f) => (
            <div key={f.id} className="p-2.5 bg-slate-50 border rounded flex justify-between">
              <span className="font-semibold">{f.fechaOperativa.slice(0, 10)}</span>
              <span>{f.totalBultos} bultos — <strong>{formatCOP(f.valorTotalInventario)}</strong></span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

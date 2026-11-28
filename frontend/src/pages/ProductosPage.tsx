import React, { useEffect, useState } from 'react';
import { apiFetch, formatCOP } from '../api/client';

interface Variedad {
  id: number;
  nombre: string;
  _count: { productos: number };
}

interface Producto {
  id: number;
  codigo: string;
  nombre: string;
  calibre: string;
  pesoBultoKg: string;
  stockBultos: string;
  valorUnitarioVigente: string;
  variedad: { nombre: string };
}

export function ProductosPage() {
  const [variedades, setVariedades] = useState<Variedad[]>([]);
  const [productos, setProductos] = useState<Producto[]>([]);
  const [nuevaVar, setNuevaVar] = useState('');
  const [msg, setMsg] = useState('');

  const load = () => {
    apiFetch<{ items: Variedad[] }>('/productos/variedades').then((r) => setVariedades(r.items));
    apiFetch<{ items: Producto[] }>('/productos').then((r) => setProductos(r.items));
  };

  useEffect(() => {
    load();
  }, []);

  const crearVariedad = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!nuevaVar.trim()) return;
    await apiFetch('/productos/variedades', { method: 'POST', body: JSON.stringify({ nombre: nuevaVar }) });
    setNuevaVar('');
    load();
  };

  const generar14 = async (variedadId: number) => {
    setMsg('');
    const res = await apiFetch<{ totalCreadas: number }>(`/productos/variedades/${variedadId}/generar-referencias`, {
      method: 'POST',
    });
    setMsg(`Se generaron ${res.totalCreadas} referencias (50Kg y 65Kg).`);
    load();
  };

  return (
    <div className="space-y-6">
      <h1 className="text-xl font-bold text-slate-900">Catálogo de Variedades y Referencias</h1>
      {msg && <div className="p-2.5 bg-emerald-50 border border-emerald-200 text-emerald-800 rounded text-sm">{msg}</div>}

      <div className="bg-white p-4 rounded-lg border border-slate-200 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-semibold text-sm text-slate-700">Variedades de Papa</h2>
          <form onSubmit={crearVariedad} className="flex gap-2">
            <input
              placeholder="Nueva variedad (ej. Pastusa)"
              value={nuevaVar}
              onChange={(e) => setNuevaVar(e.target.value)}
            />
            <button type="submit" className="px-3 py-1.5 bg-slate-800 text-white text-xs font-bold rounded">
              + Variedad
            </button>
          </form>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {variedades.map((v) => (
            <div key={v.id} className="p-3 border rounded-md flex items-center justify-between bg-slate-50">
              <div>
                <div className="font-bold text-slate-800">{v.nombre}</div>
                <div className="text-xs text-slate-500">{v._count.productos} referencias creadas</div>
              </div>
              <button
                onClick={() => generar14(v.id)}
                className="px-2.5 py-1 bg-amber-500 hover:bg-amber-600 text-slate-950 text-xs font-bold rounded"
              >
                Generar 14 refs
              </button>
            </div>
          ))}
        </div>
      </div>

      <div className="bg-white rounded-lg border border-slate-200 overflow-x-auto">
        <table className="w-full text-sm text-left">
          <thead className="bg-slate-100 text-xs uppercase text-slate-600">
            <tr>
              <th className="p-2.5">Código</th>
              <th className="p-2.5">Producto</th>
              <th className="p-2.5">Peso</th>
              <th className="p-2.5 text-right">Stock (Bultos)</th>
              <th className="p-2.5 text-right">Valor/Bulto Vigente</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {productos.map((p) => (
              <tr key={p.id}>
                <td className="p-2.5 font-mono font-bold">{p.codigo}</td>
                <td className="p-2.5 font-medium">{p.nombre}</td>
                <td className="p-2.5 text-xs">{p.pesoBultoKg} Kg</td>
                <td className="p-2.5 text-right font-mono font-bold">{p.stockBultos}</td>
                <td className="p-2.5 text-right font-mono">{formatCOP(p.valorUnitarioVigente)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

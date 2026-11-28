import React, { useEffect, useState } from 'react';
import { apiFetch, formatCOP } from '../api/client';

interface Tercero {
  id: number;
  codigo: string;
  nombre: string;
  documento: string | null;
  telefono: string | null;
  ubicacion: string | null;
  esCliente: boolean;
  esProveedor: boolean;
  esLavadero: boolean;
  esTransportador: boolean;
  esSocioPrestamista: boolean;
  esGenericoCaja: boolean;
  nivelRiesgo: string;
  diasPlazoDefecto: number;
  saldoPorCobrar: string;
  saldoPorPagar: string;
}

export function TercerosPage() {
  const [items, setItems] = useState<Tercero[]>([]);
  const [search, setSearch] = useState('');
  const [ficha, setFicha] = useState<{
    tercero: Tercero;
    posicionNeta: string;
    facturasAbiertas: Array<{ id: number; consecutivo: string; saldoPendiente: string }>;
    obligacionesAbiertas: Array<{ id: number; consecutivo: string; origen: string; saldoPendiente: string }>;
  } | null>(null);

  const [form, setForm] = useState({
    nombre: '',
    telefono: '',
    ubicacion: '',
    esCliente: true,
    esProveedor: false,
    esLavadero: false,
    esTransportador: false,
    esSocioPrestamista: false,
    nivelRiesgo: 'BUENO',
    diasPlazoDefecto: 15,
  });
  const [msg, setMsg] = useState('');

  const load = () => {
    apiFetch<{ items: Tercero[] }>(`/terceros?search=${encodeURIComponent(search)}`)
      .then((r) => setItems(r.items))
      .catch((e) => setMsg(e.message));
  };

  useEffect(() => {
    load();
  }, [search]);

  const crear = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg('');
    try {
      await apiFetch('/terceros', { method: 'POST', body: JSON.stringify(form) });
      setForm({ ...form, nombre: '', telefono: '', ubicacion: '' });
      setMsg('Tercero creado correctamente');
      load();
    } catch (err) {
      setMsg((err as Error).message);
    }
  };

  const verFicha = async (id: number) => {
    const res = await apiFetch<typeof ficha>(`/terceros/${id}/ficha360`);
    setFicha(res);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-xl font-bold text-slate-900">Maestro Único de Terceros (360°)</h1>
        <input
          placeholder="Buscar por código o nombre..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="w-64"
        />
      </div>

      {msg && <div className="p-2.5 bg-amber-50 border border-amber-200 rounded text-sm">{msg}</div>}

      <form onSubmit={crear} className="bg-white p-4 rounded-lg border border-slate-200 space-y-3">
        <h2 className="font-semibold text-sm text-slate-700">Nuevo Tercero Multi-Rol</h2>
        <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
          <input
            placeholder="Nombre / Razón Social *"
            value={form.nombre}
            onChange={(e) => setForm({ ...form, nombre: e.target.value })}
            required
          />
          <input
            placeholder="Teléfono"
            value={form.telefono}
            onChange={(e) => setForm({ ...form, telefono: e.target.value })}
          />
          <input
            placeholder="Ubicación / Local"
            value={form.ubicacion}
            onChange={(e) => setForm({ ...form, ubicacion: e.target.value })}
          />
          <select
            value={form.nivelRiesgo}
            onChange={(e) => setForm({ ...form, nivelRiesgo: e.target.value })}
          >
            <option value="EXCELENTE">Riesgo: EXCELENTE</option>
            <option value="BUENO">Riesgo: BUENO</option>
            <option value="REGULAR">Riesgo: REGULAR</option>
            <option value="RESTRINGIDO">Riesgo: RESTRINGIDO</option>
            <option value="BLOQUEADO">Riesgo: BLOQUEADO</option>
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-4 text-xs font-medium text-slate-700">
          <label className="flex items-center gap-1.5">
            <input type="checkbox" checked={form.esCliente} onChange={(e) => setForm({ ...form, esCliente: e.target.checked })} />
            Cliente
          </label>
          <label className="flex items-center gap-1.5">
            <input type="checkbox" checked={form.esProveedor} onChange={(e) => setForm({ ...form, esProveedor: e.target.checked })} />
            Proveedor
          </label>
          <label className="flex items-center gap-1.5">
            <input type="checkbox" checked={form.esLavadero} onChange={(e) => setForm({ ...form, esLavadero: e.target.checked })} />
            Lavadero
          </label>
          <label className="flex items-center gap-1.5">
            <input type="checkbox" checked={form.esTransportador} onChange={(e) => setForm({ ...form, esTransportador: e.target.checked })} />
            Transportador
          </label>
          <label className="flex items-center gap-1.5">
            <input type="checkbox" checked={form.esSocioPrestamista} onChange={(e) => setForm({ ...form, esSocioPrestamista: e.target.checked })} />
            Socio / Prestamista
          </label>
          <button type="submit" className="ml-auto px-4 py-1.5 bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold rounded">
            + Guardar Tercero
          </button>
        </div>
      </form>

      <div className="bg-white rounded-lg border border-slate-200 overflow-x-auto">
        <table className="w-full text-sm text-left">
          <thead className="bg-slate-100 text-xs uppercase text-slate-600">
            <tr>
              <th className="p-2.5">Código</th>
              <th className="p-2.5">Nombre</th>
              <th className="p-2.5">Roles</th>
              <th className="p-2.5 text-right">Por Cobrar (CxC)</th>
              <th className="p-2.5 text-right">Por Pagar (CxP)</th>
              <th className="p-2.5">Acción</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {items.map((t) => (
              <tr key={t.id} className="hover:bg-slate-50">
                <td className="p-2.5 font-mono font-bold">{t.codigo}</td>
                <td className="p-2.5 font-medium">{t.nombre}</td>
                <td className="p-2.5 text-xs space-x-1">
                  {t.esCliente && <span className="px-1.5 py-0.5 bg-blue-100 text-blue-800 rounded">Cli</span>}
                  {t.esProveedor && <span className="px-1.5 py-0.5 bg-amber-100 text-amber-800 rounded">Prov</span>}
                  {t.esLavadero && <span className="px-1.5 py-0.5 bg-cyan-100 text-cyan-800 rounded">Lav</span>}
                  {t.esTransportador && <span className="px-1.5 py-0.5 bg-purple-100 text-purple-800 rounded">Flete</span>}
                  {t.esSocioPrestamista && <span className="px-1.5 py-0.5 bg-emerald-100 text-emerald-800 rounded">Socio</span>}
                </td>
                <td className="p-2.5 text-right font-mono text-blue-700">{formatCOP(t.saldoPorCobrar)}</td>
                <td className="p-2.5 text-right font-mono text-rose-700">{formatCOP(t.saldoPorPagar)}</td>
                <td className="p-2.5">
                  <button
                    onClick={() => verFicha(t.id)}
                    className="text-xs px-2.5 py-1 bg-slate-800 text-white rounded hover:bg-slate-700"
                  >
                    Ficha 360°
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {ficha && (
        <div className="bg-white p-4 rounded-lg border-2 border-amber-400 space-y-3">
          <div className="flex justify-between items-center">
            <h3 className="font-bold text-lg">
              Ficha 360° — {ficha.tercero.codigo} {ficha.tercero.nombre}
            </h3>
            <button onClick={() => setFicha(null)} className="text-xs px-2 py-1 bg-slate-200 rounded">
              Cerrar
            </button>
          </div>
          <div className="grid grid-cols-3 gap-3 text-sm">
            <div className="p-2.5 bg-blue-50 rounded">
              <span className="text-xs text-blue-600">Nos debe (CxC)</span>
              <div className="font-bold text-blue-900">{formatCOP(ficha.tercero.saldoPorCobrar)}</div>
            </div>
            <div className="p-2.5 bg-rose-50 rounded">
              <span className="text-xs text-rose-600">Le debemos (CxP)</span>
              <div className="font-bold text-rose-900">{formatCOP(ficha.tercero.saldoPorPagar)}</div>
            </div>
            <div className="p-2.5 bg-slate-100 rounded">
              <span className="text-xs text-slate-600">Posición Neta</span>
              <div className="font-bold">{formatCOP(ficha.posicionNeta)}</div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

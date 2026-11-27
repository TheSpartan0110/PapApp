import React, { useCallback, useEffect, useState } from 'react';
import { Edit2, Plus, Power, Search } from 'lucide-react';
import { apiRequest } from '../api/client';
import { Modal } from '../components/Modal';
import { Producto, TipoProducto } from '../types/api';
import { formatBultos, formatCOP, formatKg } from '../utils/format';

const ETIQUETAS_TIPO: Record<TipoProducto, { label: string; badge: string }> = {
  SUCIA: {
    label: 'Papa Sucia / Bruta',
    badge: 'bg-amber-100 text-amber-800 border-amber-200',
  },
  CLASIFICADA: {
    label: 'Clasificada Principal',
    badge: 'bg-emerald-100 text-emerald-800 border-emerald-200',
  },
  SUBPRODUCTO: {
    label: 'Subproducto',
    badge: 'bg-slate-100 text-slate-700 border-slate-200',
  },
};

interface FormProductoState {
  nombre: string;
  variedad: string;
  tipo: TipoProducto;
  pesoBultoKg: string;
  costoReferencia: string;
  observaciones: string;
}

const FORM_INICIAL: FormProductoState = {
  nombre: '',
  variedad: 'Capira',
  tipo: 'CLASIFICADA',
  pesoBultoKg: '50',
  costoReferencia: '',
  observaciones: '',
};

export function ProductosPage() {
  const [productos, setProductos] = useState<Producto[]>([]);
  const [cargando, setCargando] = useState(true);
  const [busqueda, setBusqueda] = useState('');
  const [filtroTipo, setFiltroTipo] = useState<string>('');
  const [mostrarInactivos, setMostrarInactivos] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [modalAbierto, setModalAbierto] = useState(false);
  const [editando, setEditando] = useState<Producto | null>(null);
  const [form, setForm] = useState<FormProductoState>(FORM_INICIAL);
  const [guardando, setGuardando] = useState(false);

  const cargarProductos = useCallback(async () => {
    setCargando(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (busqueda.trim()) params.set('busqueda', busqueda.trim());
      if (filtroTipo) params.set('tipo', filtroTipo);
      if (!mostrarInactivos) params.set('activo', 'true');

      const res = await apiRequest<{ items: Producto[] }>(`/api/productos?${params.toString()}`);
      setProductos(res.items);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error cargando catálogo de productos');
    } finally {
      setCargando(false);
    }
  }, [busqueda, filtroTipo, mostrarInactivos]);

  useEffect(() => {
    const timer = setTimeout(() => void cargarProductos(), 180);
    return () => clearTimeout(timer);
  }, [cargarProductos]);

  const abrirCrear = () => {
    setEditando(null);
    setForm(FORM_INICIAL);
    setModalAbierto(true);
  };

  const abrirEditar = (prod: Producto) => {
    setEditando(prod);
    setForm({
      nombre: prod.nombre,
      variedad: prod.variedad,
      tipo: prod.tipo,
      pesoBultoKg: String(prod.pesoBultoKg),
      costoReferencia: prod.costoReferencia !== null ? String(prod.costoReferencia) : '',
      observaciones: prod.observaciones || '',
    });
    setModalAbierto(true);
  };

  const handleGuardar = async (e: React.FormEvent) => {
    e.preventDefault();
    setGuardando(true);
    setError(null);

    try {
      const payload = {
        nombre: form.nombre.trim(),
        variedad: form.variedad.trim(),
        tipo: form.tipo,
        pesoBultoKg: Number(form.pesoBultoKg || 50),
        costoReferencia: form.costoReferencia.trim() !== '' ? Number(form.costoReferencia) : null,
        observaciones: form.observaciones.trim() || null,
      };

      if (editando) {
        await apiRequest(`/api/productos/${editando.id}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
      } else {
        await apiRequest('/api/productos', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
      }

      setModalAbierto(false);
      await cargarProductos();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo guardar el producto');
    } finally {
      setGuardando(false);
    }
  };

  const alternarEstado = async (prod: Producto) => {
    try {
      await apiRequest(`/api/productos/${prod.id}/estado`, {
        method: 'PATCH',
        body: JSON.stringify({
          activo: !prod.activo,
          motivo: prod.activo ? 'Inactivado desde catálogo' : 'Reactivado desde catálogo',
        }),
      });
      await cargarProductos();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo actualizar el estado');
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h2 className="text-2xl font-bold text-slate-900">Catálogo de Productos</h2>
          <p className="text-sm text-slate-600">
            Control en bultos fraccionados con peso informativo por producto (50 Kg por defecto).
          </p>
        </div>
        <button
          type="button"
          onClick={abrirCrear}
          className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-800"
        >
          <Plus className="h-4 w-4" />
          Nuevo Producto
        </button>
      </div>

      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </div>
      )}

      {/* Filtros */}
      <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
          <input
            type="text"
            value={busqueda}
            onChange={(e) => setBusqueda(e.target.value)}
            placeholder="Buscar por nombre o variedad (ej. Capira, Pastusa, Nevada)..."
            className="w-full rounded-lg border border-slate-300 py-2 pl-9 pr-3 text-sm"
          />
        </div>

        <select
          value={filtroTipo}
          onChange={(e) => setFiltroTipo(e.target.value)}
          className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
        >
          <option value="">Todos los tipos</option>
          <option value="SUCIA">Papa Sucia / Sin Clasificar</option>
          <option value="CLASIFICADA">Clasificada Principal</option>
          <option value="SUBPRODUCTO">Subproducto</option>
        </select>

        <label className="inline-flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
          <input
            type="checkbox"
            checked={mostrarInactivos}
            onChange={(e) => setMostrarInactivos(e.target.checked)}
            className="rounded border-slate-300 text-amber-600"
          />
          Ver inactivos
        </label>
      </div>

      {/* Tabla */}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 text-xs uppercase text-slate-500">
              <tr>
                <th className="px-5 py-3">Producto</th>
                <th className="px-5 py-3">Variedad</th>
                <th className="px-5 py-3">Tipo</th>
                <th className="px-5 py-3 text-right">Stock (Bultos)</th>
                <th className="px-5 py-3 text-right">Equiv. Informativa</th>
                <th className="px-5 py-3 text-right">Costo Promedio</th>
                <th className="px-5 py-3 text-right">Costo Ref. Subprod.</th>
                <th className="px-5 py-3 text-center">Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {productos.map((prod) => {
                const infoTipo = ETIQUETAS_TIPO[prod.tipo];
                return (
                  <tr
                    key={prod.id}
                    className={`hover:bg-slate-50/80 ${!prod.activo ? 'opacity-55 bg-slate-50' : ''}`}
                  >
                    <td className="px-5 py-3">
                      <div className="font-semibold text-slate-900">{prod.nombre}</div>
                      {prod.observaciones && (
                        <div className="text-xs text-slate-500 truncate max-w-xs">
                          {prod.observaciones}
                        </div>
                      )}
                    </td>
                    <td className="px-5 py-3 text-slate-700">{prod.variedad}</td>
                    <td className="px-5 py-3">
                      <span
                        className={`inline-flex rounded-full border px-2.5 py-0.5 text-xs font-medium ${infoTipo.badge}`}
                      >
                        {infoTipo.label}
                      </span>
                    </td>
                    <td className="px-5 py-3 text-right font-semibold tabular-nums text-slate-900">
                      {formatBultos(prod.stockBultos)}
                    </td>
                    <td className="px-5 py-3 text-right tabular-nums text-slate-500">
                      {formatKg(prod.stockKgInformativo)}{' '}
                      <span className="text-[11px] text-slate-400">({prod.pesoBultoKg} Kg/b)</span>
                    </td>
                    <td className="px-5 py-3 text-right tabular-nums text-slate-800">
                      {formatCOP(prod.costoPromedio)}
                    </td>
                    <td className="px-5 py-3 text-right tabular-nums text-slate-600">
                      {prod.costoReferencia !== null ? formatCOP(prod.costoReferencia) : '—'}
                    </td>
                    <td className="px-5 py-3">
                      <div className="flex items-center justify-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => abrirEditar(prod)}
                          className="rounded-lg p-1.5 text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                          title="Editar producto"
                        >
                          <Edit2 className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void alternarEstado(prod)}
                          className={`rounded-lg p-1.5 ${
                            prod.activo
                              ? 'text-slate-500 hover:bg-red-50 hover:text-red-600'
                              : 'text-emerald-600 hover:bg-emerald-50'
                          }`}
                          title={prod.activo ? 'Inactivar' : 'Reactivar'}
                        >
                          <Power className="h-4 w-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
              {!cargando && productos.length === 0 && (
                <tr>
                  <td colSpan={8} className="px-5 py-8 text-center text-slate-500">
                    No se encontraron productos con los filtros seleccionados.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Modal Crear / Editar */}
      <Modal
        abierto={modalAbierto}
        titulo={editando ? `Editar Producto: ${editando.nombre}` : 'Nuevo Producto de Papa'}
        onCerrar={() => setModalAbierto(false)}
      >
        <form onSubmit={handleGuardar} className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label className="mb-1 block text-sm font-medium text-slate-700">
                Nombre Comercial *
              </label>
              <input
                type="text"
                required
                autoFocus
                value={form.nombre}
                onChange={(e) => setForm({ ...form, nombre: e.target.value })}
                placeholder="Ej. Pastusa Primera o Nevada Rechazo"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label className="mb-1 block text-sm font-medium text-slate-700">Variedad *</label>
              <input
                type="text"
                required
                value={form.variedad}
                onChange={(e) => setForm({ ...form, variedad: e.target.value })}
                placeholder="Ej. Capira, Pastusa, Roja, Nevada"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label className="mb-1 block text-sm font-medium text-slate-700">
                Tipo en Inventario *
              </label>
              <select
                value={form.tipo}
                onChange={(e) => setForm({ ...form, tipo: e.target.value as TipoProducto })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                <option value="SUCIA">Papa Sucia / Sin Clasificar</option>
                <option value="CLASIFICADA">Clasificada Principal</option>
                <option value="SUBPRODUCTO">Subproducto</option>
              </select>
            </div>

            <div>
              <label className="mb-1 block text-sm font-medium text-slate-700">
                Peso Estándar por Bulto (Kg) *
              </label>
              <input
                type="number"
                step="0.01"
                min="1"
                required
                value={form.pesoBultoKg}
                onChange={(e) => setForm({ ...form, pesoBultoKg: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm tabular-nums"
              />
            </div>

            <div>
              <label className="mb-1 block text-sm font-medium text-slate-700">
                Costo Referencia Subproducto (COP)
              </label>
              <input
                type="number"
                step="100"
                min="0"
                value={form.costoReferencia}
                onChange={(e) => setForm({ ...form, costoReferencia: e.target.value })}
                placeholder="Opcional (ej. 35000)"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm tabular-nums"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="mb-1 block text-sm font-medium text-slate-700">Observaciones</label>
              <textarea
                rows={2}
                value={form.observaciones}
                onChange={(e) => setForm({ ...form, observaciones: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setModalAbierto(false)}
              className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={guardando}
              className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-60"
            >
              {guardando ? 'Guardando...' : editando ? 'Guardar Cambios' : 'Crear Producto'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

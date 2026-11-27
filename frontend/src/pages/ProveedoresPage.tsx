import React, { useCallback, useEffect, useState } from 'react';
import { Edit2, Plus, Power, Search } from 'lucide-react';
import { apiRequest } from '../api/client';
import { Modal } from '../components/Modal';
import { Proveedor } from '../types/api';
import { formatCOP } from '../utils/format';

interface FormProveedorState {
  nombre: string;
  documento: string;
  telefono: string;
  ubicacion: string;
  observaciones: string;
}

const FORM_INICIAL: FormProveedorState = {
  nombre: '',
  documento: '',
  telefono: '',
  ubicacion: '',
  observaciones: '',
};

export function ProveedoresPage() {
  const [proveedores, setProveedores] = useState<Proveedor[]>([]);
  const [cargando, setCargando] = useState(true);
  const [busqueda, setBusqueda] = useState('');
  const [mostrarInactivos, setMostrarInactivos] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [modalAbierto, setModalAbierto] = useState(false);
  const [editando, setEditando] = useState<Proveedor | null>(null);
  const [form, setForm] = useState<FormProveedorState>(FORM_INICIAL);
  const [guardando, setGuardando] = useState(false);

  const cargarProveedores = useCallback(async () => {
    setCargando(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (busqueda.trim()) params.set('busqueda', busqueda.trim());
      if (!mostrarInactivos) params.set('activo', 'true');

      const res = await apiRequest<{ items: Proveedor[] }>(`/api/proveedores?${params.toString()}`);
      setProveedores(res.items);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error cargando proveedores');
    } finally {
      setCargando(false);
    }
  }, [busqueda, mostrarInactivos]);

  useEffect(() => {
    const timer = setTimeout(() => void cargarProveedores(), 180);
    return () => clearTimeout(timer);
  }, [cargarProveedores]);

  const abrirCrear = () => {
    setEditando(null);
    setForm(FORM_INICIAL);
    setModalAbierto(true);
  };

  const abrirEditar = (prov: Proveedor) => {
    setEditando(prov);
    setForm({
      nombre: prov.nombre,
      documento: prov.documento || '',
      telefono: prov.telefono || '',
      ubicacion: prov.ubicacion || '',
      observaciones: prov.observaciones || '',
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
        documento: form.documento.trim() || null,
        telefono: form.telefono.trim() || null,
        ubicacion: form.ubicacion.trim() || null,
        observaciones: form.observaciones.trim() || null,
      };

      if (editando) {
        await apiRequest(`/api/proveedores/${editando.id}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
      } else {
        await apiRequest('/api/proveedores', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
      }

      setModalAbierto(false);
      await cargarProveedores();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo guardar el proveedor');
    } finally {
      setGuardando(false);
    }
  };

  const alternarEstado = async (prov: Proveedor) => {
    try {
      await apiRequest(`/api/proveedores/${prov.id}/estado`, {
        method: 'PATCH',
        body: JSON.stringify({
          activo: !prov.activo,
          motivo: prov.activo ? 'Inactivado desde directorio' : 'Reactivado desde directorio',
        }),
      });
      await cargarProveedores();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo actualizar el estado');
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h2 className="text-2xl font-bold text-slate-900">Proveedores y Agricultores</h2>
          <p className="text-sm text-slate-600">
            Directorio de proveedores de papa y control de cuentas por pagar.
          </p>
        </div>
        <button
          type="button"
          onClick={abrirCrear}
          className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-800"
        >
          <Plus className="h-4 w-4" />
          Nuevo Proveedor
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
            placeholder="Buscar por nombre, documento, teléfono o municipio/vereda..."
            className="w-full rounded-lg border border-slate-300 py-2 pl-9 pr-3 text-sm"
          />
        </div>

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
                <th className="px-5 py-3">Proveedor</th>
                <th className="px-5 py-3">Teléfono</th>
                <th className="px-5 py-3">Zona / Vereda / Municipio</th>
                <th className="px-5 py-3">Observaciones</th>
                <th className="px-5 py-3 text-right">Saldo por Pagar</th>
                <th className="px-5 py-3 text-center">Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {proveedores.map((prov) => (
                <tr
                  key={prov.id}
                  className={`hover:bg-slate-50/80 ${!prov.activo ? 'opacity-55 bg-slate-50' : ''}`}
                >
                  <td className="px-5 py-3">
                    <div className="font-semibold text-slate-900">{prov.nombre}</div>
                    <div className="text-xs text-slate-500">
                      {prov.documento ? `Doc/NIT: ${prov.documento}` : 'Sin documento'}
                    </div>
                  </td>
                  <td className="px-5 py-3 text-slate-700">{prov.telefono || '—'}</td>
                  <td className="px-5 py-3 text-slate-700">{prov.ubicacion || '—'}</td>
                  <td className="px-5 py-3 text-xs text-slate-500 max-w-xs truncate">
                    {prov.observaciones || '—'}
                  </td>
                  <td className="px-5 py-3 text-right font-semibold tabular-nums text-slate-900">
                    {formatCOP(prov.saldoPorPagar)}
                  </td>
                  <td className="px-5 py-3">
                    <div className="flex items-center justify-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => abrirEditar(prov)}
                        className="rounded-lg p-1.5 text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                        title="Editar proveedor"
                      >
                        <Edit2 className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void alternarEstado(prov)}
                        className={`rounded-lg p-1.5 ${
                          prov.activo
                            ? 'text-slate-500 hover:bg-red-50 hover:text-red-600'
                            : 'text-emerald-600 hover:bg-emerald-50'
                        }`}
                        title={prov.activo ? 'Inactivar' : 'Reactivar'}
                      >
                        <Power className="h-4 w-4" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
              {!cargando && proveedores.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-5 py-8 text-center text-slate-500">
                    No hay proveedores registrados aún.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Modal */}
      <Modal
        abierto={modalAbierto}
        titulo={editando ? `Editar Proveedor: ${editando.nombre}` : 'Nuevo Proveedor'}
        onCerrar={() => setModalAbierto(false)}
      >
        <form onSubmit={handleGuardar} className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label className="mb-1 block text-sm font-medium text-slate-700">
                Nombre del Proveedor / Finca *
              </label>
              <input
                type="text"
                required
                autoFocus
                value={form.nombre}
                onChange={(e) => setForm({ ...form, nombre: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label className="mb-1 block text-sm font-medium text-slate-700">
                Cédula / NIT
              </label>
              <input
                type="text"
                value={form.documento}
                onChange={(e) => setForm({ ...form, documento: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label className="mb-1 block text-sm font-medium text-slate-700">Teléfono</label>
              <input
                type="text"
                value={form.telefono}
                onChange={(e) => setForm({ ...form, telefono: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="mb-1 block text-sm font-medium text-slate-700">
                Zona / Vereda / Municipio
              </label>
              <input
                type="text"
                value={form.ubicacion}
                onChange={(e) => setForm({ ...form, ubicacion: e.target.value })}
                placeholder="Ej. La Unión, Ipiales, Ventaquemada..."
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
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
              {guardando ? 'Guardando...' : editando ? 'Guardar Cambios' : 'Crear Proveedor'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

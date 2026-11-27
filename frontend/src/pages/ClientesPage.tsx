import React, { useCallback, useEffect, useState } from 'react';
import { Edit2, Plus, Power, Search, ShieldAlert } from 'lucide-react';
import { apiRequest } from '../api/client';
import { Modal } from '../components/Modal';
import { Cliente, NivelRiesgoCliente } from '../types/api';
import { formatCOP } from '../utils/format';

const BADGES_RIESGO: Record<NivelRiesgoCliente, string> = {
  EXCELENTE: 'bg-emerald-100 text-emerald-800 border-emerald-200',
  BUENO: 'bg-blue-100 text-blue-800 border-blue-200',
  REGULAR: 'bg-amber-100 text-amber-800 border-amber-200',
  RESTRINGIDO: 'bg-orange-100 text-orange-800 border-orange-200',
  BLOQUEADO: 'bg-red-100 text-red-800 border-red-200',
};

interface FormClienteState {
  nombre: string;
  documento: string;
  telefono: string;
  direccion: string;
  nivelRiesgo: NivelRiesgoCliente;
  diasPlazoDefecto: string;
  cupoCredito: string;
  observaciones: string;
}

const FORM_INICIAL: FormClienteState = {
  nombre: '',
  documento: '',
  telefono: '',
  direccion: '',
  nivelRiesgo: 'BUENO',
  diasPlazoDefecto: '15',
  cupoCredito: '',
  observaciones: '',
};

export function ClientesPage() {
  const [clientes, setClientes] = useState<Cliente[]>([]);
  const [cargando, setCargando] = useState(true);
  const [busqueda, setBusqueda] = useState('');
  const [filtroRiesgo, setFiltroRiesgo] = useState('');
  const [mostrarInactivos, setMostrarInactivos] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [modalAbierto, setModalAbierto] = useState(false);
  const [editando, setEditando] = useState<Cliente | null>(null);
  const [form, setForm] = useState<FormClienteState>(FORM_INICIAL);
  const [guardando, setGuardando] = useState(false);

  const cargarClientes = useCallback(async () => {
    setCargando(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (busqueda.trim()) params.set('busqueda', busqueda.trim());
      if (filtroRiesgo) params.set('nivelRiesgo', filtroRiesgo);
      if (!mostrarInactivos) params.set('activo', 'true');

      const res = await apiRequest<{ items: Cliente[] }>(`/api/clientes?${params.toString()}`);
      setClientes(res.items);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error cargando clientes');
    } finally {
      setCargando(false);
    }
  }, [busqueda, filtroRiesgo, mostrarInactivos]);

  useEffect(() => {
    const timer = setTimeout(() => void cargarClientes(), 180);
    return () => clearTimeout(timer);
  }, [cargarClientes]);

  const abrirCrear = () => {
    setEditando(null);
    setForm(FORM_INICIAL);
    setModalAbierto(true);
  };

  const abrirEditar = (cli: Cliente) => {
    setEditando(cli);
    setForm({
      nombre: cli.nombre,
      documento: cli.documento || '',
      telefono: cli.telefono || '',
      direccion: cli.direccion || '',
      nivelRiesgo: cli.nivelRiesgo,
      diasPlazoDefecto: String(cli.diasPlazoDefecto),
      cupoCredito: cli.cupoCredito !== null ? String(cli.cupoCredito) : '',
      observaciones: cli.observaciones || '',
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
        direccion: form.direccion.trim() || null,
        nivelRiesgo: form.nivelRiesgo,
        diasPlazoDefecto: Number(form.diasPlazoDefecto || 0),
        cupoCredito: form.cupoCredito.trim() !== '' ? Number(form.cupoCredito) : null,
        observaciones: form.observaciones.trim() || null,
      };

      if (editando) {
        await apiRequest(`/api/clientes/${editando.id}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
      } else {
        await apiRequest('/api/clientes', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
      }

      setModalAbierto(false);
      await cargarClientes();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo guardar el cliente');
    } finally {
      setGuardando(false);
    }
  };

  const alternarEstado = async (cli: Cliente) => {
    try {
      await apiRequest(`/api/clientes/${cli.id}/estado`, {
        method: 'PATCH',
        body: JSON.stringify({
          activo: !cli.activo,
          motivo: cli.activo ? 'Inactivado desde directorio' : 'Reactivado desde directorio',
        }),
      });
      await cargarClientes();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo cambiar el estado del cliente');
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h2 className="text-2xl font-bold text-slate-900">Directorio de Clientes y Cartera</h2>
          <p className="text-sm text-slate-600">
            Niveles de riesgo, días de plazo para vencimiento y cupos máximos de crédito.
          </p>
        </div>
        <button
          type="button"
          onClick={abrirCrear}
          className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-800"
        >
          <Plus className="h-4 w-4" />
          Nuevo Cliente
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
            placeholder="Buscar por nombre, documento/NIT, teléfono o ubicación..."
            className="w-full rounded-lg border border-slate-300 py-2 pl-9 pr-3 text-sm"
          />
        </div>

        <select
          value={filtroRiesgo}
          onChange={(e) => setFiltroRiesgo(e.target.value)}
          className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
        >
          <option value="">Todos los niveles de riesgo</option>
          <option value="EXCELENTE">Excelente</option>
          <option value="BUENO">Bueno</option>
          <option value="REGULAR">Regular</option>
          <option value="RESTRINGIDO">Restringido</option>
          <option value="BLOQUEADO">Bloqueado (Solo Contado)</option>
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
                <th className="px-5 py-3">Cliente</th>
                <th className="px-5 py-3">Contacto / Ubicación</th>
                <th className="px-5 py-3">Nivel de Riesgo</th>
                <th className="px-5 py-3 text-right">Plazo Crédito</th>
                <th className="px-5 py-3 text-right">Cupo Máximo</th>
                <th className="px-5 py-3 text-right">Saldo por Cobrar</th>
                <th className="px-5 py-3 text-center">Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {clientes.map((cli) => (
                <tr
                  key={cli.id}
                  className={`hover:bg-slate-50/80 ${!cli.activo ? 'opacity-55 bg-slate-50' : ''}`}
                >
                  <td className="px-5 py-3">
                    <div className="flex items-center gap-2 font-semibold text-slate-900">
                      <span>{cli.nombre}</span>
                      {cli.esMostrador && (
                        <span className="rounded bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-800 border border-amber-200">
                          Sistema • Contado
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-slate-500">
                      {cli.documento ? `Doc/NIT: ${cli.documento}` : 'Sin documento'}
                    </div>
                  </td>
                  <td className="px-5 py-3 text-xs text-slate-600">
                    <div>{cli.telefono || 'Sin teléfono'}</div>
                    <div className="text-slate-400 truncate max-w-xs">{cli.direccion || '—'}</div>
                  </td>
                  <td className="px-5 py-3">
                    <span
                      className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-medium ${BADGES_RIESGO[cli.nivelRiesgo]}`}
                    >
                      {cli.nivelRiesgo === 'BLOQUEADO' && <ShieldAlert className="h-3 w-3" />}
                      {cli.nivelRiesgo}
                    </span>
                  </td>
                  <td className="px-5 py-3 text-right tabular-nums text-slate-700">
                    {cli.esMostrador ? 'Contado (0d)' : `${cli.diasPlazoDefecto} días`}
                  </td>
                  <td className="px-5 py-3 text-right tabular-nums text-slate-600">
                    {cli.cupoCredito !== null ? formatCOP(cli.cupoCredito) : 'Sin tope'}
                  </td>
                  <td className="px-5 py-3 text-right font-semibold tabular-nums text-slate-900">
                    {formatCOP(cli.saldoPorCobrar)}
                  </td>
                  <td className="px-5 py-3">
                    <div className="flex items-center justify-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => abrirEditar(cli)}
                        className="rounded-lg p-1.5 text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                        title="Editar cliente"
                      >
                        <Edit2 className="h-4 w-4" />
                      </button>
                      {!cli.esMostrador && (
                        <button
                          type="button"
                          onClick={() => void alternarEstado(cli)}
                          className={`rounded-lg p-1.5 ${
                            cli.activo
                              ? 'text-slate-500 hover:bg-red-50 hover:text-red-600'
                              : 'text-emerald-600 hover:bg-emerald-50'
                          }`}
                          title={cli.activo ? 'Inactivar' : 'Reactivar'}
                        >
                          <Power className="h-4 w-4" />
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
              {!cargando && clientes.length === 0 && (
                <tr>
                  <td colSpan={7} className="px-5 py-8 text-center text-slate-500">
                    No se encontraron clientes.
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
        titulo={editando ? `Editar Cliente: ${editando.nombre}` : 'Nuevo Cliente'}
        onCerrar={() => setModalAbierto(false)}
      >
        <form onSubmit={handleGuardar} className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label className="mb-1 block text-sm font-medium text-slate-700">
                Nombre Completo o Razón Social *
              </label>
              <input
                type="text"
                required
                autoFocus
                disabled={editando?.esMostrador}
                value={form.nombre}
                onChange={(e) => setForm({ ...form, nombre: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-100"
              />
            </div>

            <div>
              <label className="mb-1 block text-sm font-medium text-slate-700">
                Documento / NIT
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
                Dirección / Puesto / Plaza
              </label>
              <input
                type="text"
                value={form.direccion}
                onChange={(e) => setForm({ ...form, direccion: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>

            {!editando?.esMostrador && (
              <>
                <div>
                  <label className="mb-1 block text-sm font-medium text-slate-700">
                    Nivel de Riesgo *
                  </label>
                  <select
                    value={form.nivelRiesgo}
                    onChange={(e) =>
                      setForm({ ...form, nivelRiesgo: e.target.value as NivelRiesgoCliente })
                    }
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  >
                    <option value="EXCELENTE">Excelente</option>
                    <option value="BUENO">Bueno</option>
                    <option value="REGULAR">Regular</option>
                    <option value="RESTRINGIDO">Restringido (Valida cupo/mora)</option>
                    <option value="BLOQUEADO">Bloqueado (Solo Contado)</option>
                  </select>
                </div>

                <div>
                  <label className="mb-1 block text-sm font-medium text-slate-700">
                    Días de Plazo Crédito *
                  </label>
                  <input
                    type="number"
                    min="0"
                    max="365"
                    required
                    value={form.diasPlazoDefecto}
                    onChange={(e) => setForm({ ...form, diasPlazoDefecto: e.target.value })}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm tabular-nums"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="mb-1 block text-sm font-medium text-slate-700">
                    Cupo Máximo de Crédito (COP)
                  </label>
                  <input
                    type="number"
                    step="10000"
                    min="0"
                    value={form.cupoCredito}
                    onChange={(e) => setForm({ ...form, cupoCredito: e.target.value })}
                    placeholder="Dejar vacío si no tiene tope fijo"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm tabular-nums"
                  />
                </div>
              </>
            )}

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
              {guardando ? 'Guardando...' : editando ? 'Guardar Cambios' : 'Crear Cliente'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

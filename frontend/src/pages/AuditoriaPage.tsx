import { useCallback, useEffect, useState } from 'react';
import { Eye, Search } from 'lucide-react';
import { apiRequest } from '../api/client';
import { Modal } from '../components/Modal';
import { RegistroAuditoria } from '../types/api';
import { formatFechaHora } from '../utils/format';

export function AuditoriaPage() {
  const [registros, setRegistros] = useState<RegistroAuditoria[]>([]);
  const [cargando, setCargando] = useState(true);
  const [busqueda, setBusqueda] = useState('');
  const [entidad, setEntidad] = useState('');
  const [desde, setDesde] = useState('');
  const [hasta, setHasta] = useState('');
  const [seleccionado, setSeleccionado] = useState<RegistroAuditoria | null>(null);

  const cargar = useCallback(async () => {
    setCargando(true);
    try {
      const params = new URLSearchParams();
      if (busqueda.trim()) params.set('busqueda', busqueda.trim());
      if (entidad) params.set('entidad', entidad);
      if (desde) params.set('desde', desde);
      if (hasta) params.set('hasta', hasta);
      params.set('limit', '100');

      const res = await apiRequest<{ items: RegistroAuditoria[] }>(
        `/api/auditoria?${params.toString()}`,
      );
      setRegistros(res.items);
    } finally {
      setCargando(false);
    }
  }, [busqueda, entidad, desde, hasta]);

  useEffect(() => {
    const timer = setTimeout(() => void cargar(), 200);
    return () => clearTimeout(timer);
  }, [cargar]);

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-2xl font-bold text-slate-900">Bitácora de Auditoría Inmutable</h2>
        <p className="text-sm text-slate-600">
          Registro cronológico (America/Bogota) de accesos, creaciones, ediciones y respaldos.
        </p>
      </div>

      {/* Filtros */}
      <div className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:grid-cols-4">
        <div className="relative sm:col-span-2">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
          <input
            type="text"
            value={busqueda}
            onChange={(e) => setBusqueda(e.target.value)}
            placeholder="Buscar por motivo, usuario o ID..."
            className="w-full rounded-lg border border-slate-300 py-2 pl-9 pr-3 text-sm"
          />
        </div>

        <select
          value={entidad}
          onChange={(e) => setEntidad(e.target.value)}
          className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
        >
          <option value="">Todas las entidades</option>
          <option value="Producto">Producto</option>
          <option value="Cliente">Cliente</option>
          <option value="Proveedor">Proveedor</option>
          <option value="Usuario">Usuario</option>
          <option value="Configuracion">Configuración</option>
          <option value="Backup">Respaldo (Backup)</option>
        </select>

        <div className="flex items-center gap-2">
          <input
            type="date"
            value={desde}
            onChange={(e) => setDesde(e.target.value)}
            title="Desde"
            className="w-full rounded-lg border border-slate-300 px-2.5 py-2 text-xs"
          />
          <input
            type="date"
            value={hasta}
            onChange={(e) => setHasta(e.target.value)}
            title="Hasta"
            className="w-full rounded-lg border border-slate-300 px-2.5 py-2 text-xs"
          />
        </div>
      </div>

      {/* Tabla */}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 text-xs uppercase text-slate-500">
              <tr>
                <th className="px-5 py-3">Fecha y Hora</th>
                <th className="px-5 py-3">Usuario</th>
                <th className="px-5 py-3">Acción</th>
                <th className="px-5 py-3">Entidad</th>
                <th className="px-5 py-3">Motivo</th>
                <th className="px-5 py-3 text-center">Detalle</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {registros.map((reg) => (
                <tr key={reg.id} className="hover:bg-slate-50/80">
                  <td className="px-5 py-3 whitespace-nowrap tabular-nums text-slate-600">
                    {formatFechaHora(reg.fechaHora)}
                  </td>
                  <td className="px-5 py-3 font-medium text-slate-900">
                    {reg.usuario ? `@${reg.usuario.username}` : 'Sistema'}
                  </td>
                  <td className="px-5 py-3">
                    <span className="rounded-md bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-700">
                      {reg.accion}
                    </span>
                  </td>
                  <td className="px-5 py-3 text-slate-700">{reg.entidad}</td>
                  <td className="px-5 py-3 text-slate-600">{reg.motivo || '—'}</td>
                  <td className="px-5 py-3 text-center">
                    <button
                      type="button"
                      onClick={() => setSeleccionado(reg)}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100"
                    >
                      <Eye className="h-3.5 w-3.5" />
                      Inspeccionar
                    </button>
                  </td>
                </tr>
              ))}
              {!cargando && registros.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-5 py-8 text-center text-slate-500">
                    Sin registros para los criterios seleccionados.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Modal comparativo */}
      <Modal
        abierto={Boolean(seleccionado)}
        titulo="Detalle Inmutable de Auditoría"
        onCerrar={() => setSeleccionado(null)}
        maxWidthClass="max-w-3xl"
      >
        {seleccionado && (
          <div className="space-y-4 text-sm">
            <div className="grid grid-cols-2 gap-3 rounded-lg bg-slate-50 p-3 text-xs sm:grid-cols-4">
              <div>
                <span className="text-slate-500 block">Fecha:</span>
                <strong className="text-slate-900">{formatFechaHora(seleccionado.fechaHora)}</strong>
              </div>
              <div>
                <span className="text-slate-500 block">Usuario:</span>
                <strong className="text-slate-900">
                  {seleccionado.usuario ? `@${seleccionado.usuario.username}` : 'Sistema'}
                </strong>
              </div>
              <div>
                <span className="text-slate-500 block">Entidad / Acción:</span>
                <strong className="text-slate-900">
                  {seleccionado.entidad} • {seleccionado.accion}
                </strong>
              </div>
              <div>
                <span className="text-slate-500 block">IP Local:</span>
                <strong className="text-slate-900">{seleccionado.ipOrigen || 'Local'}</strong>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <div>
                <h4 className="mb-1.5 text-xs font-semibold uppercase text-slate-500">
                  Valor Anterior
                </h4>
                <pre className="max-h-72 overflow-auto rounded-lg bg-slate-900 p-3 text-xs text-slate-200">
                  {seleccionado.valorAnterior
                    ? JSON.stringify(seleccionado.valorAnterior, null, 2)
                    : 'N/A (Registro nuevo o evento puntual)'}
                </pre>
              </div>
              <div>
                <h4 className="mb-1.5 text-xs font-semibold uppercase text-slate-500">
                  Valor Nuevo
                </h4>
                <pre className="max-h-72 overflow-auto rounded-lg bg-slate-900 p-3 text-xs text-emerald-300">
                  {seleccionado.valorNuevo
                    ? JSON.stringify(seleccionado.valorNuevo, null, 2)
                    : 'N/A'}
                </pre>
              </div>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}

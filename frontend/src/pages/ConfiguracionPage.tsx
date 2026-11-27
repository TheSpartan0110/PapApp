import React, { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Building2,
  DatabaseBackup,
  Download,
  KeyRound,
  Plus,
  Power,
  Save,
  UserCog,
} from 'lucide-react';
import { apiRequest, descargarArchivoAutenticado } from '../api/client';
import { Modal } from '../components/Modal';
import { useAuth } from '../context/AuthContext';
import { BackupArchivo, ConfiguracionNegocio, Usuario } from '../types/api';
import { formatBytes, formatFechaHora } from '../utils/format';

type TabKey = 'negocio' | 'usuarios' | 'backups';

export function ConfiguracionPage() {
  const { usuario: usuarioActual } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const tabInicial = (searchParams.get('tab') as TabKey) || 'negocio';
  const [tab, setTab] = useState<TabKey>(tabInicial);

  const [mensaje, setMensaje] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Estado Configuración
  const [config, setConfig] = useState<ConfiguracionNegocio | null>(null);
  const [guardandoConfig, setGuardandoConfig] = useState(false);

  // Estado Usuarios
  const [usuarios, setUsuarios] = useState<Usuario[]>([]);
  const [modalUsuario, setModalUsuario] = useState(false);
  const [nuevoUsername, setNuevoUsername] = useState('');
  const [nuevoNombre, setNuevoNombre] = useState('');
  const [nuevoPassword, setNuevoPassword] = useState('');

  const [modalPassword, setModalPassword] = useState<Usuario | null>(null);
  const [resetPassValue, setResetPassValue] = useState('');

  // Estado Backups
  const [backups, setBackups] = useState<BackupArchivo[]>([]);
  const [directorioBackups, setDirectorioBackups] = useState('');
  const [creandoBackup, setCreandoBackup] = useState(false);

  const cambiarTab = (nueva: TabKey) => {
    setTab(nueva);
    setSearchParams({ tab: nueva });
    setMensaje(null);
    setError(null);
  };

  const cargarTodo = useCallback(async () => {
    try {
      const [cfgRes, usrRes, bkpRes] = await Promise.all([
        apiRequest<{ configuracion: ConfiguracionNegocio }>('/api/configuracion'),
        apiRequest<{ items: Usuario[] }>('/api/usuarios'),
        apiRequest<{ directorio: string; items: BackupArchivo[] }>('/api/backups'),
      ]);
      setConfig(cfgRes.configuracion);
      setUsuarios(usrRes.items);
      setBackups(bkpRes.items);
      setDirectorioBackups(bkpRes.directorio);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error cargando configuración');
    }
  }, []);

  useEffect(() => {
    void cargarTodo();
  }, [cargarTodo]);

  const guardarConfiguracion = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!config) return;
    setGuardandoConfig(true);
    setError(null);
    setMensaje(null);
    try {
      const res = await apiRequest<{ configuracion: ConfiguracionNegocio }>('/api/configuracion', {
        method: 'PUT',
        body: JSON.stringify(config),
      });
      setConfig(res.configuracion);
      setMensaje('Parámetros del negocio y respaldos actualizados correctamente.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error guardando configuración');
    } finally {
      setGuardandoConfig(false);
    }
  };

  const crearUsuario = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      await apiRequest('/api/usuarios', {
        method: 'POST',
        body: JSON.stringify({
          username: nuevoUsername.trim(),
          nombre: nuevoNombre.trim(),
          password: nuevoPassword,
        }),
      });
      setModalUsuario(false);
      setNuevoUsername('');
      setNuevoNombre('');
      setNuevoPassword('');
      setMensaje('Usuario creado correctamente.');
      await cargarTodo();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo crear el usuario');
    }
  };

  const alternarEstadoUsuario = async (u: Usuario) => {
    setError(null);
    try {
      await apiRequest(`/api/usuarios/${u.id}/estado`, {
        method: 'PATCH',
        body: JSON.stringify({
          activo: !u.activo,
          motivo: u.activo
            ? 'Inactivación de acceso desde panel de usuarios'
            : 'Reactivación de acceso desde panel de usuarios',
        }),
      });
      await cargarTodo();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo cambiar el estado del usuario');
    }
  };

  const confirmarResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!modalPassword) return;
    setError(null);
    try {
      await apiRequest(`/api/usuarios/${modalPassword.id}/reset-password`, {
        method: 'POST',
        body: JSON.stringify({ newPassword: resetPassValue }),
      });
      setModalPassword(null);
      setResetPassValue('');
      setMensaje(`Contraseña actualizada para @${modalPassword.username}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error restableciendo contraseña');
    }
  };

  const crearYDescargarRespaldo = async () => {
    setCreandoBackup(true);
    setError(null);
    setMensaje(null);
    try {
      const res = await apiRequest<{ backup: BackupArchivo }>('/api/backups', {
        method: 'POST',
      });
      await descargarArchivoAutenticado(
        `/api/backups/${encodeURIComponent(res.backup.filename)}/download`,
        res.backup.filename,
      );
      setMensaje(`Respaldo ${res.backup.filename} creado y descargado exitosamente.`);
      await cargarTodo();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No fue posible generar el respaldo');
    } finally {
      setCreandoBackup(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-bold text-slate-900">Configuración, Usuarios y Respaldos</h2>
        <p className="text-sm text-slate-600">
          Encabezado para PDFs Media Carta/A4, consecutivos legibles, cuentas nominativas y copias
          de seguridad.
        </p>
      </div>

      {/* Pestañas */}
      <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-3">
        <button
          type="button"
          onClick={() => cambiarTab('negocio')}
          className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-medium ${
            tab === 'negocio'
              ? 'bg-slate-900 text-white'
              : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-50'
          }`}
        >
          <Building2 className="h-4 w-4" />
          Negocio y Consecutivos PDF
        </button>

        <button
          type="button"
          onClick={() => cambiarTab('usuarios')}
          className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-medium ${
            tab === 'usuarios'
              ? 'bg-slate-900 text-white'
              : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-50'
          }`}
        >
          <UserCog className="h-4 w-4" />
          Usuarios Nominativos
        </button>

        <button
          type="button"
          onClick={() => cambiarTab('backups')}
          className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-medium ${
            tab === 'backups'
              ? 'bg-slate-900 text-white'
              : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-50'
          }`}
        >
          <DatabaseBackup className="h-4 w-4" />
          Copias de Seguridad (Backups)
        </button>
      </div>

      {mensaje && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
          {mensaje}
        </div>
      )}
      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </div>
      )}

      {/* TAB 1: NEGOCIO Y CONSECUTIVOS */}
      {tab === 'negocio' && config && (
        <form
          onSubmit={guardarConfiguracion}
          className="space-y-6 rounded-xl border border-slate-200 bg-white p-6 shadow-sm"
        >
          <div>
            <h3 className="text-base font-semibold text-slate-900">
              Encabezado para Comprobantes PDF (Media Carta / A4)
            </h3>
            <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-sm font-medium text-slate-700">
                  Nombre de la Comercializadora *
                </label>
                <input
                  type="text"
                  required
                  value={config.nombreNegocio}
                  onChange={(e) => setConfig({ ...config, nombreNegocio: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>

              <div>
                <label className="mb-1 block text-sm font-medium text-slate-700">
                  NIT / Documento
                </label>
                <input
                  type="text"
                  value={config.documentoNit || ''}
                  onChange={(e) => setConfig({ ...config, documentoNit: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>

              <div>
                <label className="mb-1 block text-sm font-medium text-slate-700">Teléfono</label>
                <input
                  type="text"
                  value={config.telefono || ''}
                  onChange={(e) => setConfig({ ...config, telefono: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>

              <div>
                <label className="mb-1 block text-sm font-medium text-slate-700">Ciudad</label>
                <input
                  type="text"
                  value={config.ciudad || ''}
                  onChange={(e) => setConfig({ ...config, ciudad: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="mb-1 block text-sm font-medium text-slate-700">
                  Dirección / Bodega
                </label>
                <input
                  type="text"
                  value={config.direccion || ''}
                  onChange={(e) => setConfig({ ...config, direccion: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="mb-1 block text-sm font-medium text-slate-700">
                  Pie de Página en PDFs
                </label>
                <input
                  type="text"
                  value={config.leyendaPdf || ''}
                  onChange={(e) => setConfig({ ...config, leyendaPdf: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
            </div>
          </div>

          <div className="border-t border-slate-200 pt-5">
            <h3 className="text-base font-semibold text-slate-900">
              Prefijos y Numeración Consecutiva Actual
            </h3>
            <div className="mt-4 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-7">
              {[
                { label: 'Ventas', key: 'prefijoVenta' as const, num: config.consecutivoVenta },
                { label: 'Compras', key: 'prefijoCompra' as const, num: config.consecutivoCompra },
                { label: 'Abonos', key: 'prefijoAbono' as const, num: config.consecutivoAbono },
                {
                  label: 'Pagos Prov.',
                  key: 'prefijoPagoProveedor' as const,
                  num: config.consecutivoPagoProveedor,
                },
                {
                  label: 'Devoluciones',
                  key: 'prefijoDevolucion' as const,
                  num: config.consecutivoDevolucion,
                },
                {
                  label: 'Cierres Caja',
                  key: 'prefijoCierreCaja' as const,
                  num: config.consecutivoCierreCaja,
                },
                {
                  label: 'Clasificación',
                  key: 'prefijoClasificacion' as const,
                  num: config.consecutivoClasificacion,
                },
              ].map((item) => (
                <div key={item.key} className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                  <label className="block text-xs font-medium text-slate-600">{item.label}</label>
                  <input
                    type="text"
                    maxLength={6}
                    value={config[item.key]}
                    onChange={(e) =>
                      setConfig({ ...config, [item.key]: e.target.value.toUpperCase() })
                    }
                    className="mt-1 w-full rounded border border-slate-300 bg-white px-2 py-1 text-sm font-bold uppercase"
                  />
                  <div className="mt-1 text-[11px] tabular-nums text-slate-500">
                    Actual: {String(item.num).padStart(6, '0')}
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="flex justify-end pt-2">
            <button
              type="submit"
              disabled={guardandoConfig}
              className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-5 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-60"
            >
              <Save className="h-4 w-4" />
              {guardandoConfig ? 'Guardando...' : 'Guardar Configuración'}
            </button>
          </div>
        </form>
      )}

      {/* TAB 2: USUARIOS */}
      {tab === 'usuarios' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <p className="text-sm text-slate-600">
              Todas las cuentas tienen rol operativo completo (<strong>ADMINISTRADOR</strong>) y
              dejan trazabilidad individual en Auditoría.
            </p>
            <button
              type="button"
              onClick={() => setModalUsuario(true)}
              className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800"
            >
              <Plus className="h-4 w-4" />
              Nuevo Usuario
            </button>
          </div>

          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                <tr>
                  <th className="px-5 py-3">Nombre</th>
                  <th className="px-5 py-3">Usuario Login</th>
                  <th className="px-5 py-3">Estado</th>
                  <th className="px-5 py-3">Último Acceso</th>
                  <th className="px-5 py-3 text-center">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {usuarios.map((u) => (
                  <tr key={u.id} className="hover:bg-slate-50">
                    <td className="px-5 py-3 font-semibold text-slate-900">{u.nombre}</td>
                    <td className="px-5 py-3 font-mono text-xs text-slate-700">@{u.username}</td>
                    <td className="px-5 py-3">
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${
                          u.activo
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-red-100 text-red-700'
                        }`}
                      >
                        {u.activo ? 'Activo' : 'Inactivo'}
                      </span>
                    </td>
                    <td className="px-5 py-3 tabular-nums text-slate-600">
                      {formatFechaHora(u.ultimoAcceso)}
                    </td>
                    <td className="px-5 py-3">
                      <div className="flex items-center justify-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setModalPassword(u);
                            setResetPassValue('');
                          }}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100"
                        >
                          <KeyRound className="h-3.5 w-3.5" />
                          Cambiar Clave
                        </button>

                        {u.id !== usuarioActual?.id && (
                          <button
                            type="button"
                            onClick={() => void alternarEstadoUsuario(u)}
                            className={`rounded-lg p-1.5 ${
                              u.activo
                                ? 'text-slate-500 hover:bg-red-50 hover:text-red-600'
                                : 'text-emerald-600 hover:bg-emerald-50'
                            }`}
                            title={u.activo ? 'Inactivar acceso inmediatamente' : 'Reactivar acceso'}
                          >
                            <Power className="h-4 w-4" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 3: BACKUPS */}
      {tab === 'backups' && config && (
        <div className="space-y-6">
          <div className="flex flex-col justify-between gap-4 rounded-xl border border-slate-200 bg-white p-6 shadow-sm sm:flex-row sm:items-center">
            <div>
              <h3 className="text-base font-semibold text-slate-900">
                Respaldo Manual Instantáneo (1 Clic)
              </h3>
              <p className="mt-1 text-sm text-slate-600">
                Genera un volcado comprimido <code>.sql.gz</code> en{' '}
                <code className="rounded bg-slate-100 px-1.5 py-0.5 text-xs">
                  {directorioBackups || '/backups'}
                </code>{' '}
                y descarga una copia directa a este computador.
              </p>
            </div>
            <button
              type="button"
              disabled={creandoBackup}
              onClick={() => void crearYDescargarRespaldo()}
              className="inline-flex shrink-0 items-center gap-2 rounded-lg bg-amber-500 px-5 py-2.5 text-sm font-semibold text-slate-950 hover:bg-amber-400 disabled:opacity-60"
            >
              <DatabaseBackup className="h-4 w-4" />
              {creandoBackup ? 'Generando respaldo...' : 'Crear y Descargar Respaldo Ahora'}
            </button>
          </div>

          <form
            onSubmit={guardarConfiguracion}
            className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm space-y-4"
          >
            <h3 className="text-base font-semibold text-slate-900">
              Programación de Respaldo Automático Diario
            </h3>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3 items-end">
              <label className="flex items-center gap-2.5 text-sm font-medium text-slate-700 pb-2">
                <input
                  type="checkbox"
                  checked={config.backupAutomaticoActivo}
                  onChange={(e) =>
                    setConfig({ ...config, backupAutomaticoActivo: e.target.checked })
                  }
                  className="h-4 w-4 rounded border-slate-300 text-amber-600"
                />
                Activar respaldo diario automático
              </label>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">
                  Hora diaria (America/Bogota)
                </label>
                <input
                  type="time"
                  value={config.horaBackupAutomatico}
                  onChange={(e) =>
                    setConfig({ ...config, horaBackupAutomatico: e.target.value })
                  }
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">
                  Días de retención de copias
                </label>
                <input
                  type="number"
                  min="1"
                  max="3650"
                  value={config.diasRetencionBackups}
                  onChange={(e) =>
                    setConfig({ ...config, diasRetencionBackups: Number(e.target.value) })
                  }
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm tabular-nums"
                />
              </div>
            </div>
            <div className="flex justify-end">
              <button
                type="submit"
                disabled={guardandoConfig}
                className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800"
              >
                <Save className="h-3.5 w-3.5" />
                Guardar Programación
              </button>
            </div>
          </form>

          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
            <div className="border-b border-slate-200 px-6 py-4">
              <h3 className="text-base font-semibold text-slate-900">
                Historial de Archivos de Respaldo Disponibles
              </h3>
            </div>
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                <tr>
                  <th className="px-6 py-3">Archivo</th>
                  <th className="px-6 py-3">Fecha de Creación</th>
                  <th className="px-6 py-3 text-right">Tamaño</th>
                  <th className="px-6 py-3 text-center">Descargar</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {backups.map((b) => (
                  <tr key={b.filename} className="hover:bg-slate-50">
                    <td className="px-6 py-3 font-mono text-xs font-medium text-slate-900">
                      {b.filename}
                    </td>
                    <td className="px-6 py-3 tabular-nums text-slate-600">
                      {formatFechaHora(b.createdAt)}
                    </td>
                    <td className="px-6 py-3 text-right tabular-nums text-slate-600">
                      {formatBytes(b.sizeBytes)}
                    </td>
                    <td className="px-6 py-3 text-center">
                      <button
                        type="button"
                        onClick={() =>
                          void descargarArchivoAutenticado(
                            `/api/backups/${encodeURIComponent(b.filename)}/download`,
                            b.filename,
                          )
                        }
                        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100"
                      >
                        <Download className="h-3.5 w-3.5" />
                        Descargar
                      </button>
                    </td>
                  </tr>
                ))}
                {backups.length === 0 && (
                  <tr>
                    <td colSpan={4} className="px-6 py-8 text-center text-slate-500">
                      Aún no existen archivos en la carpeta de respaldos.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Modal Nuevo Usuario */}
      <Modal
        abierto={modalUsuario}
        titulo="Crear Nuevo Usuario Nominativo"
        onCerrar={() => setModalUsuario(false)}
      >
        <form onSubmit={crearUsuario} className="space-y-4">
          <div>
            <label className="mb-1 block text-sm font-medium text-slate-700">
              Nombre Completo *
            </label>
            <input
              type="text"
              required
              autoFocus
              value={nuevoNombre}
              onChange={(e) => setNuevoNombre(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="mb-1 block text-sm font-medium text-slate-700">
              Usuario (login en minúsculas) *
            </label>
            <input
              type="text"
              required
              value={nuevoUsername}
              onChange={(e) => setNuevoUsername(e.target.value.toLowerCase())}
              placeholder="ej. contabilidad"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="mb-1 block text-sm font-medium text-slate-700">
              Contraseña Inicial (mínimo 6 caracteres) *
            </label>
            <input
              type="password"
              required
              minLength={6}
              value={nuevoPassword}
              onChange={(e) => setNuevoPassword(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setModalUsuario(false)}
              className="rounded-lg border border-slate-300 px-4 py-2 text-sm text-slate-700"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white"
            >
              Crear Usuario
            </button>
          </div>
        </form>
      </Modal>

      {/* Modal Reset Password */}
      <Modal
        abierto={Boolean(modalPassword)}
        titulo={`Cambiar Contraseña: @${modalPassword?.username || ''}`}
        onCerrar={() => setModalPassword(null)}
      >
        <form onSubmit={confirmarResetPassword} className="space-y-4">
          <div>
            <label className="mb-1 block text-sm font-medium text-slate-700">
              Nueva Contraseña *
            </label>
            <input
              type="password"
              required
              autoFocus
              minLength={6}
              value={resetPassValue}
              onChange={(e) => setResetPassValue(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setModalPassword(null)}
              className="rounded-lg border border-slate-300 px-4 py-2 text-sm text-slate-700"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white"
            >
              Actualizar Contraseña
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

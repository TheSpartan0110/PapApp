import React, { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { AlertTriangle, Ban, Banknote, CheckCircle2, Truck, Users } from 'lucide-react';
import { apiRequest } from '../api/client';
import { Modal } from '../components/Modal';
import {
  AbonoCliente,
  Cliente,
  EstadoCajaActualResponse,
  EstadoCuentaCliente,
  EstadoCuentaProveedor,
  MedioPago,
  PagoProveedor,
  Proveedor,
  ResumenCartera,
} from '../types/api';
import { formatCOP } from '../utils/format';

type TabCartera = 'clientes' | 'proveedores';

export function CarteraPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const tabInicial = (searchParams.get('tab') as TabCartera) || 'clientes';
  const [tab, setTab] = useState<TabCartera>(tabInicial);

  const [cajaActual, setCajaActual] = useState<EstadoCajaActualResponse | null>(null);
  const [resumenCartera, setResumenCartera] = useState<ResumenCartera | null>(null);
  const [clientes, setClientes] = useState<Cliente[]>([]);
  const [proveedores, setProveedores] = useState<Proveedor[]>([]);

  const [clienteIdSel, setClienteIdSel] = useState('');
  const [estadoCliente, setEstadoCliente] = useState<EstadoCuentaCliente | null>(null);

  const [proveedorIdSel, setProveedorIdSel] = useState('');
  const [estadoProveedor, setEstadoProveedor] = useState<EstadoCuentaProveedor | null>(null);

  const [error, setError] = useState<string | null>(null);
  const [mensaje, setMensaje] = useState<string | null>(null);

  // Formulario Abono Cliente (RC)
  const [rcMonto, setRcMonto] = useState('');
  const [rcDescuento, setRcDescuento] = useState('0');
  const [rcMedio, setRcMedio] = useState<MedioPago>('EFECTIVO');
  const [rcRef, setRcRef] = useState('');
  const [rcModo, setRcModo] = useState<'FIFO' | 'MANUAL'>('FIFO');
  const [rcManualMap, setRcManualMap] = useState<Record<string, string>>({});
  const [rcObs, setRcObs] = useState('');
  const [guardandoRc, setGuardandoRc] = useState(false);

  // Formulario Pago Proveedor (CE)
  const [ceMonto, setCeMonto] = useState('');
  const [ceDescuento, setCeDescuento] = useState('0');
  const [ceMedio, setCeMedio] = useState<MedioPago>('EFECTIVO');
  const [ceRef, setCeRef] = useState('');
  const [ceModo, setCeModo] = useState<'FIFO' | 'MANUAL'>('FIFO');
  const [ceManualMap, setCeManualMap] = useState<Record<string, string>>({});
  const [ceObs, setCeObs] = useState('');
  const [guardandoCe, setGuardandoCe] = useState(false);

  // Modal Anulación RC / CE
  const [anularDoc, setAnularDoc] = useState<{
    tipo: 'RC' | 'CE';
    id: string;
    consecutivo: string;
  } | null>(null);
  const [motivoAnulacion, setMotivoAnulacion] = useState('');
  const [procesandoAnulacion, setProcesandoAnulacion] = useState(false);

  const cambiarTab = (nueva: TabCartera) => {
    setTab(nueva);
    setSearchParams({ tab: nueva });
    setError(null);
    setMensaje(null);
  };

  const cargarBase = useCallback(async () => {
    try {
      const [resCaja, resResumen, resClientes, resProvs] = await Promise.all([
        apiRequest<EstadoCajaActualResponse>('/api/caja/sesion-actual'),
        apiRequest<ResumenCartera>('/api/cartera/resumen'),
        apiRequest<{ items: Cliente[] }>('/api/clientes?activo=true'),
        apiRequest<{ items: Proveedor[] }>('/api/proveedores?activo=true'),
      ]);

      setCajaActual(resCaja);
      setResumenCartera(resResumen);
      const nominales = resClientes.items.filter((c) => !c.esMostrador);
      setClientes(nominales);
      setProveedores(resProvs.items);

      if (!clienteIdSel && nominales.length > 0) {
        const conDeuda = nominales.find((c) => c.saldoPorCobrar > 0) || nominales[0];
        setClienteIdSel(conDeuda.id);
      }
      if (!proveedorIdSel && resProvs.items.length > 0) {
        const conDeudaProv = resProvs.items.find((p) => p.saldoPorPagar > 0) || resProvs.items[0];
        setProveedorIdSel(conDeudaProv.id);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error cargando cartera y cuentas por pagar');
    }
  }, [clienteIdSel, proveedorIdSel]);

  const cargarEstadoCliente = useCallback(async (id: string) => {
    if (!id) return;
    const res = await apiRequest<EstadoCuentaCliente>(`/api/clientes/${id}/estado-cuenta`);
    setEstadoCliente(res);
    setRcManualMap({});
  }, []);

  const cargarEstadoProveedor = useCallback(async (id: string) => {
    if (!id) return;
    const res = await apiRequest<EstadoCuentaProveedor>(`/api/proveedores/${id}/estado-cuenta`);
    setEstadoProveedor(res);
    setCeManualMap({});
  }, []);

  useEffect(() => {
    void cargarBase();
  }, [cargarBase]);

  useEffect(() => {
    if (clienteIdSel) void cargarEstadoCliente(clienteIdSel);
  }, [clienteIdSel, cargarEstadoCliente]);

  useEffect(() => {
    if (proveedorIdSel) void cargarEstadoProveedor(proveedorIdSel);
  }, [proveedorIdSel, cargarEstadoProveedor]);

  const handleRegistrarAbono = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!clienteIdSel) return;
    setGuardandoRc(true);
    setError(null);
    setMensaje(null);
    try {
      const aplicacionesManuales =
        rcModo === 'MANUAL'
          ? Object.entries(rcManualMap)
              .filter(([, val]) => Number(val || 0) > 0)
              .map(([ventaId, val]) => ({ ventaId, montoAplicado: Number(val) }))
          : [];

      const res = await apiRequest<{ abono: AbonoCliente }>('/api/cartera/abonos', {
        method: 'POST',
        body: JSON.stringify({
          clienteId: clienteIdSel,
          montoRecibido: Number(rcMonto || 0),
          descuentoProntoPago: Number(rcDescuento || 0),
          medioPago: rcMedio,
          referenciaPago: rcRef.trim() || null,
          modoAplicacion: rcModo,
          aplicacionesManuales,
          observaciones: rcObs.trim() || null,
        }),
      });

      setMensaje(
        `Recibo ${res.abono.consecutivo} registrado. Nuevo saldo cliente: ${formatCOP(res.abono.saldoNuevo)}.`,
      );
      setRcMonto('');
      setRcDescuento('0');
      setRcRef('');
      setRcObs('');
      await Promise.all([cargarBase(), cargarEstadoCliente(clienteIdSel)]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error registrando recibo de abono');
    } finally {
      setGuardandoRc(false);
    }
  };

  const handleRegistrarPagoProveedor = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!proveedorIdSel) return;
    setGuardandoCe(true);
    setError(null);
    setMensaje(null);
    try {
      const aplicacionesManuales =
        ceModo === 'MANUAL'
          ? Object.entries(ceManualMap)
              .filter(([, val]) => Number(val || 0) > 0)
              .map(([compraId, val]) => ({ compraId, montoAplicado: Number(val) }))
          : [];

      const res = await apiRequest<{ pago: PagoProveedor }>('/api/proveedores/pagos', {
        method: 'POST',
        body: JSON.stringify({
          proveedorId: proveedorIdSel,
          montoPagado: Number(ceMonto || 0),
          descuentoProntoPago: Number(ceDescuento || 0),
          medioPago: ceMedio,
          referenciaPago: ceRef.trim() || null,
          modoAplicacion: ceModo,
          aplicacionesManuales,
          observaciones: ceObs.trim() || null,
        }),
      });

      setMensaje(
        `Comprobante ${res.pago.consecutivo} registrado. Nuevo saldo proveedor: ${formatCOP(res.pago.saldoNuevo)}.`,
      );
      setCeMonto('');
      setCeDescuento('0');
      setCeRef('');
      setCeObs('');
      await Promise.all([cargarBase(), cargarEstadoProveedor(proveedorIdSel)]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error registrando pago a proveedor');
    } finally {
      setGuardandoCe(false);
    }
  };

  const handleConfirmarAnulacion = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!anularDoc) return;
    setProcesandoAnulacion(true);
    setError(null);
    try {
      const url =
        anularDoc.tipo === 'RC'
          ? `/api/cartera/abonos/${anularDoc.id}/anular`
          : `/api/proveedores/pagos/${anularDoc.id}/anular`;

      await apiRequest(url, {
        method: 'POST',
        body: JSON.stringify({ motivo: motivoAnulacion.trim() }),
      });

      setMensaje(`Documento ${anularDoc.consecutivo} anulado y saldos restaurados.`);
      setAnularDoc(null);
      setMotivoAnulacion('');
      await cargarBase();
      if (clienteIdSel) await cargarEstadoCliente(clienteIdSel);
      if (proveedorIdSel) await cargarEstadoProveedor(proveedorIdSel);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error anulando el documento');
    } finally {
      setProcesandoAnulacion(false);
    }
  };

  const sesionAbierta = cajaActual?.sesionAbierta ?? null;

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-bold text-slate-900">
          Cartera de Clientes (RC) y Pagos a Proveedores (CE)
        </h2>
        <p className="text-sm text-slate-600">
          Imputación automática por antigüedad (FIFO) o selección manual por documento, con soporte
          de descuentos por pronto pago.
        </p>
      </div>

      {!sesionAbierta && (
        <div className="flex items-center justify-between rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          <span className="flex items-center gap-2">
            <AlertTriangle className="h-5 w-5 text-amber-600" />
            Requiere una Sesión de Caja ABIERTA para registrar abonos o pagos.
          </span>
          <Link
            to="/caja"
            className="rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white"
          >
            Ir a Caja →
          </Link>
        </div>
      )}

      {/* Pestañas */}
      <div className="flex gap-2 border-b border-slate-200 pb-3">
        <button
          type="button"
          onClick={() => cambiarTab('clientes')}
          className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-medium ${
            tab === 'clientes'
              ? 'bg-slate-900 text-white'
              : 'bg-white border border-slate-200 text-slate-700'
          }`}
        >
          <Users className="h-4 w-4" />
          Cuentas por Cobrar Clientes (RC)
        </button>

        <button
          type="button"
          onClick={() => cambiarTab('proveedores')}
          className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-medium ${
            tab === 'proveedores'
              ? 'bg-slate-900 text-white'
              : 'bg-white border border-slate-200 text-slate-700'
          }`}
        >
          <Truck className="h-4 w-4" />
          Cuentas por Pagar Proveedores (CE)
        </button>
      </div>

      {mensaje && (
        <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
          <CheckCircle2 className="h-4 w-4" />
          <span>{mensaje}</span>
        </div>
      )}
      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </div>
      )}

      {/* TAB 1: CARTERA CLIENTES */}
      {tab === 'clientes' && (
        <div className="space-y-6">
          {/* Edades de Mora */}
          {resumenCartera && (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
              <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
                <span className="text-xs text-slate-500">Total por Cobrar</span>
                <div className="mt-1 text-lg font-bold tabular-nums text-slate-900">
                  {formatCOP(resumenCartera.totalCartera)}
                </div>
              </div>
              <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-4">
                <span className="text-xs text-emerald-700">Al Día</span>
                <div className="mt-1 text-lg font-bold tabular-nums text-emerald-800">
                  {formatCOP(resumenCartera.edades.alDia)}
                </div>
              </div>
              <div className="rounded-xl border border-amber-200 bg-amber-50/50 p-4">
                <span className="text-xs text-amber-700">Mora 1–15 días</span>
                <div className="mt-1 text-lg font-bold tabular-nums text-amber-800">
                  {formatCOP(resumenCartera.edades.mora1a15)}
                </div>
              </div>
              <div className="rounded-xl border border-orange-200 bg-orange-50/50 p-4">
                <span className="text-xs text-orange-700">Mora 16–30 días</span>
                <div className="mt-1 text-lg font-bold tabular-nums text-orange-800">
                  {formatCOP(resumenCartera.edades.mora16a30)}
                </div>
              </div>
              <div className="rounded-xl border border-red-200 bg-red-50/50 p-4">
                <span className="text-xs text-red-700">Mora &gt; 30 días</span>
                <div className="mt-1 text-lg font-bold tabular-nums text-red-800">
                  {formatCOP(resumenCartera.edades.moraMayor30)}
                </div>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            {/* Formulario Abono RC */}
            <form
              onSubmit={handleRegistrarAbono}
              className="lg:col-span-5 rounded-xl border border-slate-200 bg-white p-5 shadow-sm space-y-4 h-fit"
            >
              <h3 className="text-base font-bold text-slate-900">
                Registrar Recibo de Abono (RC)
              </h3>

              <div>
                <label className="mb-1 block text-xs font-semibold uppercase text-slate-600">
                  Cliente Nominal *
                </label>
                <select
                  value={clienteIdSel}
                  onChange={(e) => setClienteIdSel(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                >
                  {clientes.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.nombre} — Saldo: {formatCOP(c.saldoPorCobrar)}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Monto Recibido (Caja) *
                  </label>
                  <input
                    type="number"
                    required
                    min="0"
                    step="0.01"
                    value={rcMonto}
                    onChange={(e) => setRcMonto(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm tabular-nums"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Desc. Pronto Pago
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={rcDescuento}
                    onChange={(e) => setRcDescuento(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm tabular-nums"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Medio de Pago *
                  </label>
                  <select
                    value={rcMedio}
                    onChange={(e) => setRcMedio(e.target.value as MedioPago)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  >
                    <option value="EFECTIVO">EFECTIVO</option>
                    <option value="TRANSFERENCIA">TRANSFERENCIA</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Modo Imputación
                  </label>
                  <select
                    value={rcModo}
                    onChange={(e) => setRcModo(e.target.value as 'FIFO' | 'MANUAL')}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  >
                    <option value="FIFO">FIFO Automático (Más antigua)</option>
                    <option value="MANUAL">Manual por Factura</option>
                  </select>
                </div>
              </div>

              <input
                type="text"
                value={rcRef}
                onChange={(e) => setRcRef(e.target.value)}
                placeholder="Referencia transferencia / comprobante (opcional)"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
              />

              <button
                type="submit"
                disabled={
                  !sesionAbierta ||
                  guardandoRc ||
                  (estadoCliente?.cliente.saldoPorCobrar ?? 0) <= 0
                }
                className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
              >
                <Banknote className="h-4 w-4" />
                {guardandoRc ? 'Aplicando Abono...' : 'Registrar Abono (RC)'}
              </button>
            </form>

            {/* Facturas Pendientes y Recibos del Cliente */}
            <div className="lg:col-span-7 space-y-4">
              <div className="rounded-xl border border-slate-200 bg-white shadow-sm overflow-hidden">
                <div className="border-b border-slate-200 px-5 py-3.5 flex justify-between items-center">
                  <h4 className="text-sm font-bold text-slate-900">
                    Facturas Abiertas de {estadoCliente?.cliente.nombre || 'Cliente'}
                  </h4>
                  <span className="text-xs font-bold text-amber-700">
                    Saldo Total: {formatCOP(estadoCliente?.cliente.saldoPorCobrar ?? 0)}
                  </span>
                </div>
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 uppercase text-slate-500">
                    <tr>
                      <th className="px-4 py-2.5">Factura</th>
                      <th className="px-4 py-2.5">Vencimiento</th>
                      <th className="px-4 py-2.5">Mora</th>
                      <th className="px-4 py-2.5 text-right">Saldo Pendiente</th>
                      {rcModo === 'MANUAL' && (
                        <th className="px-4 py-2.5 text-right">Imputar Manual</th>
                      )}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {(estadoCliente?.facturasPendientes ?? []).map((f) => (
                      <tr key={f.id}>
                        <td className="px-4 py-2.5 font-mono font-bold">{f.consecutivo}</td>
                        <td className="px-4 py-2.5 tabular-nums">{f.fechaVencimiento || '—'}</td>
                        <td className="px-4 py-2.5">
                          {f.diasMora > 0 ? (
                            <span className="rounded bg-red-100 px-2 py-0.5 font-semibold text-red-700">
                              {f.diasMora} días
                            </span>
                          ) : (
                            <span className="text-emerald-700">Al día</span>
                          )}
                        </td>
                        <td className="px-4 py-2.5 text-right font-bold tabular-nums">
                          {formatCOP(f.saldoPendiente)}
                        </td>
                        {rcModo === 'MANUAL' && (
                          <td className="px-4 py-2 text-right">
                            <input
                              type="number"
                              min="0"
                              max={f.saldoPendiente}
                              step="0.01"
                              value={rcManualMap[f.id] || ''}
                              onChange={(e) =>
                                setRcManualMap({ ...rcManualMap, [f.id]: e.target.value })
                              }
                              placeholder="0"
                              className="w-28 rounded border border-slate-300 px-2 py-1 text-right tabular-nums"
                            />
                          </td>
                        )}
                      </tr>
                    ))}
                    {(estadoCliente?.facturasPendientes.length ?? 0) === 0 && (
                      <tr>
                        <td colSpan={5} className="px-4 py-6 text-center text-slate-500">
                          Este cliente no tiene facturas con saldo pendiente.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>

              <div className="rounded-xl border border-slate-200 bg-white shadow-sm overflow-hidden">
                <div className="border-b border-slate-200 px-5 py-3">
                  <h4 className="text-xs font-bold uppercase text-slate-600">
                    Historial de Recibos RC del Cliente
                  </h4>
                </div>
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 uppercase text-slate-500">
                    <tr>
                      <th className="px-4 py-2">Recibo</th>
                      <th className="px-4 py-2">Jornada</th>
                      <th className="px-4 py-2 text-right">Recibido</th>
                      <th className="px-4 py-2 text-right">Desc.</th>
                      <th className="px-4 py-2">Facturas Afectadas</th>
                      <th className="px-4 py-2 text-center">Acción</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {(estadoCliente?.abonos ?? []).map((a) => (
                      <tr key={a.id} className={a.estado === 'ANULADA' ? 'opacity-50' : ''}>
                        <td className="px-4 py-2 font-mono font-bold">{a.consecutivo}</td>
                        <td className="px-4 py-2 tabular-nums">{a.fechaOperativa}</td>
                        <td className="px-4 py-2 text-right font-bold tabular-nums text-emerald-700">
                          {formatCOP(a.montoRecibido)}
                        </td>
                        <td className="px-4 py-2 text-right tabular-nums">
                          {formatCOP(a.descuentoProntoPago)}
                        </td>
                        <td className="px-4 py-2">
                          {a.aplicaciones
                            .map((ap) => `${ap.ventaConsecutivo} (${formatCOP(ap.montoAplicado)})`)
                            .join(', ')}
                        </td>
                        <td className="px-4 py-2 text-center">
                          {a.estado === 'ACTIVA' && sesionAbierta && (
                            <button
                              type="button"
                              onClick={() => {
                                setAnularDoc({
                                  tipo: 'RC',
                                  id: a.id,
                                  consecutivo: a.consecutivo,
                                });
                                setMotivoAnulacion('');
                              }}
                              className="inline-flex items-center gap-1 rounded border border-red-200 px-2 py-0.5 text-red-600 hover:bg-red-50"
                            >
                              <Ban className="h-3 w-3" />
                              Anular
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: PROVEEDORES (CE) */}
      {tab === 'proveedores' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <form
            onSubmit={handleRegistrarPagoProveedor}
            className="lg:col-span-5 rounded-xl border border-slate-200 bg-white p-5 shadow-sm space-y-4 h-fit"
          >
            <h3 className="text-base font-bold text-slate-900">
              Registrar Pago a Proveedor (CE)
            </h3>

            <div>
              <label className="mb-1 block text-xs font-semibold uppercase text-slate-600">
                Proveedor *
              </label>
              <select
                value={proveedorIdSel}
                onChange={(e) => setProveedorIdSel(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                {proveedores.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.nombre} — Por Pagar: {formatCOP(p.saldoPorPagar)}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Monto Pagado (Caja) *
                </label>
                <input
                  type="number"
                  required
                  min="0"
                  step="0.01"
                  value={ceMonto}
                  onChange={(e) => setCeMonto(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm tabular-nums"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Desc. Pronto Pago
                </label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={ceDescuento}
                  onChange={(e) => setCeDescuento(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm tabular-nums"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Medio de Pago *
                </label>
                <select
                  value={ceMedio}
                  onChange={(e) => setCeMedio(e.target.value as MedioPago)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                >
                  <option value="EFECTIVO">EFECTIVO</option>
                  <option value="TRANSFERENCIA">TRANSFERENCIA</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Modo Imputación
                </label>
                <select
                  value={ceModo}
                  onChange={(e) => setCeModo(e.target.value as 'FIFO' | 'MANUAL')}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                >
                  <option value="FIFO">FIFO Automático</option>
                  <option value="MANUAL">Manual por Compra</option>
                </select>
              </div>
            </div>

            <input
              type="text"
              value={ceRef}
              onChange={(e) => setCeRef(e.target.value)}
              placeholder="Referencia transferencia / comprobante (opcional)"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
            />

            <button
              type="submit"
              disabled={
                !sesionAbierta ||
                guardandoCe ||
                (estadoProveedor?.proveedor.saldoPorPagar ?? 0) <= 0
              }
              className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
            >
              <Banknote className="h-4 w-4" />
              {guardandoCe ? 'Procesando Pago...' : 'Registrar Pago Proveedor (CE)'}
            </button>
          </form>

          <div className="lg:col-span-7 space-y-4">
            <div className="rounded-xl border border-slate-200 bg-white shadow-sm overflow-hidden">
              <div className="border-b border-slate-200 px-5 py-3.5 flex justify-between items-center">
                <h4 className="text-sm font-bold text-slate-900">
                  Compras a Crédito Abiertas de {estadoProveedor?.proveedor.nombre || 'Proveedor'}
                </h4>
                <span className="text-xs font-bold text-red-700">
                  Por Pagar: {formatCOP(estadoProveedor?.proveedor.saldoPorPagar ?? 0)}
                </span>
              </div>
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 uppercase text-slate-500">
                  <tr>
                    <th className="px-4 py-2.5">Compra</th>
                    <th className="px-4 py-2.5">Vencimiento</th>
                    <th className="px-4 py-2.5 text-right">Saldo Pendiente</th>
                    {ceModo === 'MANUAL' && (
                      <th className="px-4 py-2.5 text-right">Imputar Manual</th>
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {(estadoProveedor?.comprasPendientes ?? []).map((c) => (
                    <tr key={c.id}>
                      <td className="px-4 py-2.5 font-mono font-bold">{c.consecutivo}</td>
                      <td className="px-4 py-2.5 tabular-nums">{c.fechaVencimiento || '—'}</td>
                      <td className="px-4 py-2.5 text-right font-bold tabular-nums">
                        {formatCOP(c.saldoPendienteProveedor)}
                      </td>
                      {ceModo === 'MANUAL' && (
                        <td className="px-4 py-2 text-right">
                          <input
                            type="number"
                            min="0"
                            max={c.saldoPendienteProveedor}
                            step="0.01"
                            value={ceManualMap[c.id] || ''}
                            onChange={(e) =>
                              setCeManualMap({ ...ceManualMap, [c.id]: e.target.value })
                            }
                            placeholder="0"
                            className="w-28 rounded border border-slate-300 px-2 py-1 text-right tabular-nums"
                          />
                        </td>
                      )}
                    </tr>
                  ))}
                  {(estadoProveedor?.comprasPendientes.length ?? 0) === 0 && (
                    <tr>
                      <td colSpan={4} className="px-4 py-6 text-center text-slate-500">
                        Este proveedor no tiene compras con saldo pendiente.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white shadow-sm overflow-hidden">
              <div className="border-b border-slate-200 px-5 py-3">
                <h4 className="text-xs font-bold uppercase text-slate-600">
                  Comprobantes CE Emitidos al Proveedor
                </h4>
              </div>
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 uppercase text-slate-500">
                  <tr>
                    <th className="px-4 py-2">Comprobante</th>
                    <th className="px-4 py-2">Jornada</th>
                    <th className="px-4 py-2 text-right">Pagado</th>
                    <th className="px-4 py-2 text-right">Desc.</th>
                    <th className="px-4 py-2">Compras Afectadas</th>
                    <th className="px-4 py-2 text-center">Acción</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {(estadoProveedor?.pagos ?? []).map((p) => (
                    <tr key={p.id} className={p.estado === 'ANULADA' ? 'opacity-50' : ''}>
                      <td className="px-4 py-2 font-mono font-bold">{p.consecutivo}</td>
                      <td className="px-4 py-2 tabular-nums">{p.fechaOperativa}</td>
                      <td className="px-4 py-2 text-right font-bold tabular-nums text-red-700">
                        {formatCOP(p.montoPagado)}
                      </td>
                      <td className="px-4 py-2 text-right tabular-nums">
                        {formatCOP(p.descuentoProntoPago)}
                      </td>
                      <td className="px-4 py-2">
                        {p.aplicaciones
                          .map((ap) => `${ap.compraConsecutivo} (${formatCOP(ap.montoAplicado)})`)
                          .join(', ')}
                      </td>
                      <td className="px-4 py-2 text-center">
                        {p.estado === 'ACTIVA' && sesionAbierta && (
                          <button
                            type="button"
                            onClick={() => {
                              setAnularDoc({
                                tipo: 'CE',
                                id: p.id,
                                consecutivo: p.consecutivo,
                              });
                              setMotivoAnulacion('');
                            }}
                            className="inline-flex items-center gap-1 rounded border border-red-200 px-2 py-0.5 text-red-600 hover:bg-red-50"
                          >
                            <Ban className="h-3 w-3" />
                            Anular
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* MODAL ANULACIÓN RC / CE */}
      <Modal
        abierto={Boolean(anularDoc)}
        titulo={`Anular ${anularDoc?.consecutivo || ''}`}
        onCerrar={() => setAnularDoc(null)}
      >
        <form onSubmit={handleConfirmarAnulacion} className="space-y-4">
          <p className="text-xs text-slate-600">
            Se restaurarán los saldos pendientes de las facturas/compras aplicadas y se reversará el
            movimiento en Caja.
          </p>
          <div>
            <label className="mb-1 block text-sm font-medium text-slate-700">
              Motivo Justificativo Obligatorio *
            </label>
            <input
              type="text"
              required
              minLength={5}
              autoFocus
              value={motivoAnulacion}
              onChange={(e) => setMotivoAnulacion(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setAnularDoc(null)}
              className="rounded-lg border border-slate-300 px-4 py-2 text-sm text-slate-700"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={procesandoAnulacion}
              className="rounded-lg bg-red-600 px-4 py-2 text-sm font-semibold text-white hover:bg-red-700"
            >
              {procesandoAnulacion ? 'Anulando...' : 'Confirmar Anulación'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

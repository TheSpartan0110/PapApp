import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  Ban,
  CheckCircle2,
  Eye,
  Plus,
  RotateCcw,
  ShieldAlert,
  ShoppingBag,
  Trash2,
} from 'lucide-react';
import { apiRequest } from '../api/client';
import { Modal } from '../components/Modal';
import {
  Cliente,
  DevolucionVenta,
  EstadoCajaActualResponse,
  EstadoCuentaCliente,
  MedioPago,
  ModalidadPago,
  Producto,
  Venta,
} from '../types/api';
import { formatBultos, formatCOP } from '../utils/format';

interface LineaVentaForm {
  productoId: string;
  cantidadBultos: string;
  precioUnitario: string;
  descuento: string;
}

const ULTIMO_VENDEDOR_KEY = 'papapp_ultimo_vendedor_cuaderno';

export function VentasPage() {
  const [ventas, setVentas] = useState<Venta[]>([]);
  const [devoluciones, setDevoluciones] = useState<DevolucionVenta[]>([]);
  const [clientes, setClientes] = useState<Cliente[]>([]);
  const [productos, setProductos] = useState<Producto[]>([]);
  const [cajaActual, setCajaActual] = useState<EstadoCajaActualResponse | null>(null);
  const [estadoClienteSel, setEstadoClienteSel] = useState<EstadoCuentaCliente | null>(null);

  const [tabHistorial, setTabHistorial] = useState<'ventas' | 'devoluciones'>('ventas');
  const [cargando, setCargando] = useState(true);
  const [guardandoVenta, setGuardandoVenta] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [mensaje, setMensaje] = useState<string | null>(null);

  // Formulario Captura Ágil desde Cuaderno
  const [clienteId, setClienteId] = useState('');
  const [vendedorReferencia, setVendedorReferencia] = useState(
    () => sessionStorage.getItem(ULTIMO_VENDEDOR_KEY) || '',
  );
  const [modalidadPago, setModalidadPago] = useState<ModalidadPago>('CONTADO');
  const [medioPagoInicial, setMedioPagoInicial] = useState<MedioPago>('EFECTIVO');
  const [referenciaPago, setReferenciaPago] = useState('');
  const [abonoInicial, setAbonoInicial] = useState('0');
  const [fechaVencimiento, setFechaVencimiento] = useState('');
  const [confirmacionRiesgo, setConfirmacionRiesgo] = useState(false);
  const [motivoExcepcionRiesgo, setMotivoExcepcionRiesgo] = useState('');
  const [observaciones, setObservaciones] = useState('');
  const [lineas, setLineas] = useState<LineaVentaForm[]>([
    { productoId: '', cantidadBultos: '1', precioUnitario: '', descuento: '0' },
  ]);

  // Filtros listado
  const [filtroCliente, setFiltroCliente] = useState('');
  const [filtroVendedor, setFiltroVendedor] = useState('');

  // Modales: Detalle, Devolución (DV) y Anulación (FV / DV)
  const [detalleModal, setDetalleModal] = useState<Venta | null>(null);
  const [ventaDevolver, setVentaDevolver] = useState<Venta | null>(null);
  const [cantidadesDevolver, setCantidadesDevolver] = useState<Record<string, string>>({});
  const [medioReembolsoDev, setMedioReembolsoDev] = useState<MedioPago>('EFECTIVO');
  const [motivoDevolucion, setMotivoDevolucion] = useState('');
  const [procesandoDev, setProcesandoDev] = useState(false);

  const [anulacionTarget, setAnulacionTarget] = useState<{
    tipo: 'VENTA' | 'DEVOLUCION';
    id: string;
    consecutivo: string;
  } | null>(null);
  const [motivoAnulacion, setMotivoAnulacion] = useState('');
  const [procesandoAnulacion, setProcesandoAnulacion] = useState(false);

  const cargarDatos = useCallback(async () => {
    setCargando(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (filtroCliente) params.set('clienteId', filtroCliente);
      if (filtroVendedor.trim()) params.set('vendedorReferencia', filtroVendedor.trim());

      const [resVentas, resDevs, resClientes, resProds, resCaja] = await Promise.all([
        apiRequest<{ items: Venta[] }>(`/api/ventas?${params.toString()}`),
        apiRequest<{ items: DevolucionVenta[] }>('/api/ventas/devoluciones/listado'),
        apiRequest<{ items: Cliente[] }>('/api/clientes?activo=true'),
        apiRequest<{ items: Producto[] }>('/api/productos?activo=true'),
        apiRequest<EstadoCajaActualResponse>('/api/caja/sesion-actual'),
      ]);

      setVentas(resVentas.items);
      setDevoluciones(resDevs.items);
      setClientes(resClientes.items);
      setProductos(resProds.items);
      setCajaActual(resCaja);

      if (!clienteId && resClientes.items.length > 0) {
        const mostrador = resClientes.items.find((c) => c.esMostrador) || resClientes.items[0];
        setClienteId(mostrador.id);
      }

      if (lineas.length === 1 && !lineas[0].productoId && resProds.items.length > 0) {
        const sugerido =
          resProds.items.find((p) => p.tipo === 'CLASIFICADA' && p.stockBultos > 0) ||
          resProds.items.find((p) => p.stockBultos > 0) ||
          resProds.items[0];
        setLineas([
          { productoId: sugerido.id, cantidadBultos: '1', precioUnitario: '', descuento: '0' },
        ]);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error cargando módulo de ventas');
    } finally {
      setCargando(false);
    }
  }, [filtroCliente, filtroVendedor, clienteId, lineas]);

  useEffect(() => {
    void cargarDatos();
  }, [cargarDatos]);

  const clienteSeleccionado = useMemo(
    () => clientes.find((c) => c.id === clienteId) || null,
    [clientes, clienteId],
  );

  // Consultar estado de cuenta en segundo plano cuando selecciona cliente nominal
  useEffect(() => {
    if (!clienteSeleccionado || clienteSeleccionado.esMostrador) {
      setEstadoClienteSel(null);
      if (clienteSeleccionado?.esMostrador && modalidadPago === 'CREDITO') {
        setModalidadPago('CONTADO');
      }
      return;
    }

    if (clienteSeleccionado.nivelRiesgo === 'BLOQUEADO' && modalidadPago === 'CREDITO') {
      setModalidadPago('CONTADO');
    }

    apiRequest<EstadoCuentaCliente>(`/api/clientes/${clienteSeleccionado.id}/estado-cuenta`)
      .then(setEstadoClienteSel)
      .catch(() => setEstadoClienteSel(null));
  }, [clienteSeleccionado, modalidadPago]);

  const calculoVenta = useMemo(() => {
    let totalBultos = 0;
    let totalBruto = 0;
    let totalDescuento = 0;

    const filas = lineas.map((l) => {
      const bultos = Math.max(0, Number(l.cantidadBultos || 0));
      const precio = Math.max(0, Number(l.precioUnitario || 0));
      const desc = Math.max(0, Number(l.descuento || 0));
      const bruto = bultos * precio;
      const subtotal = Math.max(0, bruto - desc);
      totalBultos += bultos;
      totalBruto += bruto;
      totalDescuento += desc;
      const prod = productos.find((p) => p.id === l.productoId);
      const excedeStock = prod ? bultos > prod.stockBultos : false;
      return { subtotal, excedeStock, stockDisponible: prod?.stockBultos ?? 0 };
    });

    const totalNeto = Math.max(0, totalBruto - totalDescuento);
    const abono = modalidadPago === 'CONTADO' ? totalNeto : Math.max(0, Number(abonoInicial || 0));
    const saldoCredito = modalidadPago === 'CREDITO' ? Math.max(0, totalNeto - abono) : 0;

    const saldoActualCli = clienteSeleccionado?.saldoPorCobrar ?? 0;
    const nuevoSaldoCli = saldoActualCli + saldoCredito;
    const cupo = clienteSeleccionado?.cupoCredito ?? null;
    const superaCupo = cupo !== null && nuevoSaldoCli > cupo;
    const tieneMora = estadoClienteSel?.riesgoActual.tieneCarteraVencida ?? false;

    const requiereConfirmacionRestringido =
      modalidadPago === 'CREDITO' &&
      clienteSeleccionado?.nivelRiesgo === 'RESTRINGIDO' &&
      (superaCupo || tieneMora);

    const hayExcesoStock = filas.some((f) => f.excedeStock);

    return {
      filas,
      totalBultos,
      totalNeto,
      abono,
      saldoCredito,
      nuevoSaldoCli,
      superaCupo,
      tieneMora,
      requiereConfirmacionRestringido,
      hayExcesoStock,
    };
  }, [lineas, productos, modalidadPago, abonoInicial, clienteSeleccionado, estadoClienteSel]);

  const limpiarFormularioParaSiguiente = () => {
    const prodSug =
      productos.find((p) => p.tipo === 'CLASIFICADA' && p.stockBultos > 0) || productos[0];
    setLineas([
      {
        productoId: prodSug?.id || '',
        cantidadBultos: '1',
        precioUnitario: '',
        descuento: '0',
      },
    ]);
    setAbonoInicial('0');
    setReferenciaPago('');
    setConfirmacionRiesgo(false);
    setMotivoExcepcionRiesgo('');
    setObservaciones('');
  };

  const handleRegistrarVenta = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (guardandoVenta || !cajaActual?.sesionAbierta) return;
    setGuardandoVenta(true);
    setError(null);
    setMensaje(null);

    try {
      if (vendedorReferencia.trim()) {
        sessionStorage.setItem(ULTIMO_VENDEDOR_KEY, vendedorReferencia.trim());
      }

      const payload = {
        clienteId,
        vendedorReferencia: vendedorReferencia.trim() || null,
        modalidadPago,
        medioPagoInicial:
          modalidadPago === 'CONTADO' || Number(abonoInicial || 0) > 0 ? medioPagoInicial : null,
        referenciaPago: referenciaPago.trim() || null,
        fechaVencimiento:
          modalidadPago === 'CREDITO' && fechaVencimiento ? fechaVencimiento : null,
        abonoInicial: modalidadPago === 'CREDITO' ? Number(abonoInicial || 0) : 0,
        confirmacionRiesgo,
        motivoExcepcionRiesgo: motivoExcepcionRiesgo.trim() || null,
        detalles: lineas.map((l) => ({
          productoId: l.productoId,
          cantidadBultos: Number(l.cantidadBultos),
          precioUnitario: Number(l.precioUnitario),
          descuento: Number(l.descuento || 0),
        })),
        observaciones: observaciones.trim() || null,
      };

      const res = await apiRequest<{ venta: Venta }>('/api/ventas', {
        method: 'POST',
        body: JSON.stringify(payload),
      });

      setMensaje(
        `Venta ${res.venta.consecutivo} registrada (${formatCOP(res.venta.total)}). Formulario listo para la siguiente línea del cuaderno.`,
      );
      limpiarFormularioParaSiguiente();
      await cargarDatos();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No fue posible registrar la venta');
    } finally {
      setGuardandoVenta(false);
    }
  };

  const abrirModalDevolucion = (v: Venta) => {
    setVentaDevolver(v);
    const inicial: Record<string, string> = {};
    for (const d of v.detalles) {
      inicial[d.id] = '0';
    }
    setCantidadesDevolver(inicial);
    setMedioReembolsoDev('EFECTIVO');
    setMotivoDevolucion('');
  };

  const simulacionDevolucion = useMemo(() => {
    if (!ventaDevolver) return { totalDevuelto: 0, aCartera: 0, aCaja: 0 };
    let totalDevuelto = 0;
    for (const d of ventaDevolver.detalles) {
      const cant = Math.max(0, Number(cantidadesDevolver[d.id] || 0));
      if (cant > 0 && d.cantidadBultos > 0) {
        const unitNeto = d.subtotal / d.cantidadBultos;
        totalDevuelto += Math.round(cant * unitNeto * 100) / 100;
      }
    }
    const aCartera = Math.min(totalDevuelto, ventaDevolver.saldoPendiente);
    const aCaja = Math.max(0, Math.round((totalDevuelto - aCartera) * 100) / 100);
    return { totalDevuelto, aCartera, aCaja };
  }, [ventaDevolver, cantidadesDevolver]);

  const handleConfirmarDevolucion = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ventaDevolver) return;
    const detalles = Object.entries(cantidadesDevolver)
      .filter(([, val]) => Number(val || 0) > 0)
      .map(([detalleVentaId, val]) => ({
        detalleVentaId,
        cantidadBultos: Number(val),
      }));

    if (detalles.length === 0) {
      setError('Ingrese al menos una cantidad mayor a 0 bultos para devolver.');
      return;
    }

    setProcesandoDev(true);
    setError(null);
    try {
      const res = await apiRequest<{ devolucion: DevolucionVenta }>('/api/ventas/devoluciones', {
        method: 'POST',
        body: JSON.stringify({
          ventaId: ventaDevolver.id,
          medioPagoReembolso: simulacionDevolucion.aCaja > 0 ? medioReembolsoDev : null,
          motivo: motivoDevolucion.trim(),
          detalles,
        }),
      });
      setMensaje(
        `Devolución ${res.devolucion.consecutivo} aplicada: ${formatCOP(res.devolucion.montoAplicadoCartera)} a cartera y ${formatCOP(res.devolucion.montoReembolsadoCaja)} reembolsados en Caja.`,
      );
      setVentaDevolver(null);
      await cargarDatos();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error registrando la devolución');
    } finally {
      setProcesandoDev(false);
    }
  };

  const handleConfirmarAnulacion = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!anulacionTarget) return;
    setProcesandoAnulacion(true);
    setError(null);
    try {
      const url =
        anulacionTarget.tipo === 'VENTA'
          ? `/api/ventas/${anulacionTarget.id}/anular`
          : `/api/ventas/devoluciones/${anulacionTarget.id}/anular`;

      await apiRequest(url, {
        method: 'POST',
        body: JSON.stringify({ motivo: motivoAnulacion.trim() }),
      });

      setMensaje(`Documento ${anulacionTarget.consecutivo} anulado y revertido con éxito.`);
      setAnulacionTarget(null);
      setMotivoAnulacion('');
      await cargarDatos();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo anular el documento');
    } finally {
      setProcesandoAnulacion(false);
    }
  };

  const sesionAbierta = cajaActual?.sesionAbierta ?? null;

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-center">
        <div>
          <h2 className="text-2xl font-bold text-slate-900">
            Captura Ágil de Ventas y Devoluciones (FV / DV)
          </h2>
          <p className="text-sm text-slate-600">
            Transcripción rápida desde cuaderno (Contado, Crédito y Mixtas) con control de riesgo y
            stock en vivo.
          </p>
        </div>
        <span className="text-xs text-slate-500">
          Atajo rápido en formulario: <kbd className="rounded bg-slate-200 px-1.5 py-0.5 font-mono">Ctrl + Enter</kbd>
        </span>
      </div>

      {!sesionAbierta && !cargando && (
        <div className="flex flex-col justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900 sm:flex-row sm:items-center">
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-5 w-5 text-amber-600 shrink-0" />
            <span>
              Abra primero la <strong>Sesión de Caja</strong> de la jornada para habilitar la
              digitación de ventas y devoluciones.
            </span>
          </div>
          <Link
            to="/caja"
            className="inline-flex shrink-0 items-center rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-700"
          >
            Ir a Abrir Caja →
          </Link>
        </div>
      )}

      {mensaje && (
        <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{mensaje}</span>
        </div>
      )}
      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </div>
      )}

      {/* FORMULARIO DIRECTO DE CAPTURA ÁGIL DESDE CUADERNO */}
      <form
        onSubmit={handleRegistrarVenta}
        onKeyDown={(e) => {
          if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
            void handleRegistrarVenta();
          }
        }}
        className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm space-y-4"
      >
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
          <div className="sm:col-span-2">
            <label className="mb-1 block text-xs font-semibold uppercase text-slate-600">
              Cliente *
            </label>
            <select
              required
              value={clienteId}
              onChange={(e) => {
                setClienteId(e.target.value);
                setConfirmacionRiesgo(false);
              }}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            >
              {clientes.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.nombre} {c.esMostrador ? '(Contado Rápido)' : `• [${c.nivelRiesgo}]`}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold uppercase text-slate-600">
              Vendedor (Cuaderno)
            </label>
            <input
              type="text"
              value={vendedorReferencia}
              onChange={(e) => setVendedorReferencia(e.target.value)}
              placeholder="Ej. Don Carlos / Piso 1"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold uppercase text-slate-600">
              Modalidad de Venta *
            </label>
            <select
              value={modalidadPago}
              onChange={(e) => setModalidadPago(e.target.value as ModalidadPago)}
              disabled={
                Boolean(clienteSeleccionado?.esMostrador) ||
                clienteSeleccionado?.nivelRiesgo === 'BLOQUEADO'
              }
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-100"
            >
              <option value="CONTADO">CONTADO (100%)</option>
              <option value="CREDITO">CRÉDITO / MIXTA</option>
            </select>
          </div>
        </div>

        {/* Semáforo de Riesgo del Cliente Nominal */}
        {clienteSeleccionado && !clienteSeleccionado.esMostrador && (
          <div
            className={`rounded-lg border px-4 py-2.5 text-xs ${
              clienteSeleccionado.nivelRiesgo === 'BLOQUEADO'
                ? 'border-red-300 bg-red-50 text-red-800'
                : clienteSeleccionado.nivelRiesgo === 'RESTRINGIDO' ||
                    calculoVenta.superaCupo ||
                    calculoVenta.tieneMora
                  ? 'border-amber-300 bg-amber-50 text-amber-900'
                  : 'border-slate-200 bg-slate-50 text-slate-700'
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 font-semibold">
                <ShieldAlert className="h-4 w-4" />
                Riesgo {clienteSeleccionado.nivelRiesgo} • Saldo actual:{' '}
                {formatCOP(clienteSeleccionado.saldoPorCobrar)}
                {clienteSeleccionado.cupoCredito !== null &&
                  ` / Cupo: ${formatCOP(clienteSeleccionado.cupoCredito)}`}
              </span>
              <span>
                Plazo defecto: {clienteSeleccionado.diasPlazoDefecto} días
                {calculoVenta.tieneMora && (
                  <strong className="ml-2 text-red-700">
                    • ¡Tiene {estadoClienteSel?.riesgoActual.cantidadFacturasVencidas} factura(s)
                    vencida(s)!
                  </strong>
                )}
              </span>
            </div>

            {calculoVenta.requiereConfirmacionRestringido && (
              <div className="mt-2.5 grid grid-cols-1 gap-2 border-t border-amber-200 pt-2.5 sm:grid-cols-2">
                <label className="flex items-center gap-2 font-semibold text-amber-950 cursor-pointer">
                  <input
                    type="checkbox"
                    required
                    checked={confirmacionRiesgo}
                    onChange={(e) => setConfirmacionRiesgo(e.target.checked)}
                    className="rounded border-amber-400 text-amber-700"
                  />
                  Autorizo explícitamente vender a crédito a cliente RESTRINGIDO
                </label>
                <input
                  type="text"
                  required
                  minLength={5}
                  value={motivoExcepcionRiesgo}
                  onChange={(e) => setMotivoExcepcionRiesgo(e.target.value)}
                  placeholder="Motivo obligatorio de autorización para Auditoría *"
                  className="rounded border border-amber-300 bg-white px-2.5 py-1 text-xs"
                />
              </div>
            )}
          </div>
        )}

        {/* Líneas de Productos */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-600">
              Productos Vendidos
            </h4>
            <button
              type="button"
              onClick={() =>
                setLineas([
                  ...lineas,
                  {
                    productoId: productos[0]?.id || '',
                    cantidadBultos: '1',
                    precioUnitario: '',
                    descuento: '0',
                  },
                ])
              }
              className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-100"
            >
              <Plus className="h-3.5 w-3.5" />
              Otra Línea
            </button>
          </div>

          {lineas.map((l, idx) => (
            <div
              key={idx}
              className="grid grid-cols-1 gap-2 rounded-lg border border-slate-200 bg-slate-50/70 p-2.5 sm:grid-cols-12 sm:items-end"
            >
              <div className="sm:col-span-4">
                <label className="mb-1 block text-[11px] font-medium text-slate-600">
                  Variedad / Clasificación *
                </label>
                <select
                  required
                  value={l.productoId}
                  onChange={(e) => {
                    const copia = [...lineas];
                    copia[idx].productoId = e.target.value;
                    setLineas(copia);
                  }}
                  className="w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                >
                  <option value="">Seleccione...</option>
                  {productos.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.nombre} — Stock: {formatBultos(p.stockBultos)}
                    </option>
                  ))}
                </select>
              </div>

              <div className="sm:col-span-2">
                <label className="mb-1 block text-[11px] font-medium text-slate-600">
                  Bultos *
                </label>
                <input
                  type="number"
                  required
                  min="0.01"
                  step="0.01"
                  value={l.cantidadBultos}
                  onChange={(e) => {
                    const copia = [...lineas];
                    copia[idx].cantidadBultos = e.target.value;
                    setLineas(copia);
                  }}
                  className={`w-full rounded border px-2.5 py-1.5 text-xs tabular-nums ${
                    calculoVenta.filas[idx]?.excedeStock
                      ? 'border-red-400 bg-red-50 text-red-800'
                      : 'border-slate-300 bg-white'
                  }`}
                />
              </div>

              <div className="sm:col-span-2">
                <label className="mb-1 block text-[11px] font-medium text-slate-600">
                  Precio Pactado / Bulto *
                </label>
                <input
                  type="number"
                  required
                  min="0"
                  step="0.01"
                  value={l.precioUnitario}
                  onChange={(e) => {
                    const copia = [...lineas];
                    copia[idx].precioUnitario = e.target.value;
                    setLineas(copia);
                  }}
                  placeholder="Ej. 125000"
                  className="w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs tabular-nums"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="mb-1 block text-[11px] font-medium text-slate-600">
                  Descuento Línea
                </label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={l.descuento}
                  onChange={(e) => {
                    const copia = [...lineas];
                    copia[idx].descuento = e.target.value;
                    setLineas(copia);
                  }}
                  className="w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs tabular-nums"
                />
              </div>

              <div className="sm:col-span-2 flex items-center justify-between">
                <div>
                  <div className="text-[10px] text-slate-500">Subtotal</div>
                  <div className="text-xs font-bold tabular-nums text-slate-900">
                    {formatCOP(calculoVenta.filas[idx]?.subtotal || 0)}
                  </div>
                </div>
                {lineas.length > 1 && (
                  <button
                    type="button"
                    onClick={() => setLineas(lineas.filter((_, i) => i !== idx))}
                    className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>

        {/* Pago / Abono Inicial y Totales */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-4 items-end pt-1">
          {modalidadPago === 'CREDITO' && (
            <>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Abono Inicial Opcional (Mixta)
                </label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={abonoInicial}
                  onChange={(e) => setAbonoInicial(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm tabular-nums"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Vencimiento (vacío = plazo cliente)
                </label>
                <input
                  type="date"
                  value={fechaVencimiento}
                  onChange={(e) => setFechaVencimiento(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                />
              </div>
            </>
          )}

          {(modalidadPago === 'CONTADO' || Number(abonoInicial || 0) > 0) && (
            <>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Medio de Pago en Caja *
                </label>
                <select
                  value={medioPagoInicial}
                  onChange={(e) => setMedioPagoInicial(e.target.value as MedioPago)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                >
                  <option value="EFECTIVO">EFECTIVO</option>
                  <option value="TRANSFERENCIA">TRANSFERENCIA</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Ref. Transferencia / Nota
                </label>
                <input
                  type="text"
                  value={referenciaPago}
                  onChange={(e) => setReferenciaPago(e.target.value)}
                  placeholder="Comprobante u observación..."
                  className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                />
              </div>
            </>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl bg-slate-900 px-5 py-3.5 text-white">
          <div className="flex flex-wrap gap-6 text-sm">
            <div>
              <span className="block text-[11px] text-slate-400">Total Bultos</span>
              <strong className="tabular-nums">{formatBultos(calculoVenta.totalBultos)}</strong>
            </div>
            <div>
              <span className="block text-[11px] text-slate-400">Total Venta</span>
              <strong className="text-base tabular-nums text-emerald-400">
                {formatCOP(calculoVenta.totalNeto)}
              </strong>
            </div>
            {modalidadPago === 'CREDITO' && (
              <div>
                <span className="block text-[11px] text-slate-400">Saldo a Cartera</span>
                <strong className="text-base tabular-nums text-amber-400">
                  {formatCOP(calculoVenta.saldoCredito)}
                </strong>
              </div>
            )}
          </div>

          <button
            type="submit"
            disabled={!sesionAbierta || guardandoVenta || calculoVenta.hayExcesoStock}
            className="inline-flex items-center gap-2 rounded-lg bg-amber-500 px-5 py-2 text-sm font-bold text-slate-950 hover:bg-amber-400 disabled:opacity-50"
          >
            <ShoppingBag className="h-4 w-4" />
            {guardandoVenta ? 'Guardando...' : 'Registrar Venta (FV)'}
          </button>
        </div>
      </form>

      {/* HISTORIAL DE VENTAS Y DEVOLUCIONES */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setTabHistorial('ventas')}
              className={`rounded-lg px-4 py-2 text-xs font-semibold ${
                tabHistorial === 'ventas'
                  ? 'bg-slate-900 text-white'
                  : 'bg-white border border-slate-200 text-slate-700'
              }`}
            >
              Facturas / Ventas ({ventas.length})
            </button>
            <button
              type="button"
              onClick={() => setTabHistorial('devoluciones')}
              className={`rounded-lg px-4 py-2 text-xs font-semibold ${
                tabHistorial === 'devoluciones'
                  ? 'bg-slate-900 text-white'
                  : 'bg-white border border-slate-200 text-slate-700'
              }`}
            >
              Devoluciones DV ({devoluciones.length})
            </button>
          </div>

          {tabHistorial === 'ventas' && (
            <div className="flex flex-wrap gap-2">
              <select
                value={filtroCliente}
                onChange={(e) => setFiltroCliente(e.target.value)}
                className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs"
              >
                <option value="">Todos los clientes</option>
                {clientes.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.nombre}
                  </option>
                ))}
              </select>
              <input
                type="text"
                value={filtroVendedor}
                onChange={(e) => setFiltroVendedor(e.target.value)}
                placeholder="Filtrar vendedor..."
                className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs"
              />
            </div>
          )}
        </div>

        {tabHistorial === 'ventas' ? (
          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                  <tr>
                    <th className="px-4 py-3">Consecutivo</th>
                    <th className="px-4 py-3">Jornada</th>
                    <th className="px-4 py-3">Cliente</th>
                    <th className="px-4 py-3">Vendedor Ref.</th>
                    <th className="px-4 py-3">Modalidad</th>
                    <th className="px-4 py-3 text-right">Bultos</th>
                    <th className="px-4 py-3 text-right">Total</th>
                    <th className="px-4 py-3 text-right">Saldo Pend.</th>
                    <th className="px-4 py-3">Estado</th>
                    <th className="px-4 py-3 text-center">Acciones</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {ventas.map((v) => (
                    <tr
                      key={v.id}
                      className={`hover:bg-slate-50 ${v.estado === 'ANULADA' ? 'opacity-50' : ''}`}
                    >
                      <td className="px-4 py-3 font-mono text-xs font-bold text-slate-900">
                        {v.consecutivo}
                      </td>
                      <td className="px-4 py-3 text-xs tabular-nums text-slate-600">
                        {v.fechaOperativa}
                      </td>
                      <td className="px-4 py-3 font-medium text-slate-900">{v.cliente?.nombre}</td>
                      <td className="px-4 py-3 text-xs text-slate-600">
                        {v.vendedorReferencia || '—'}
                      </td>
                      <td className="px-4 py-3 text-xs">{v.modalidadPago}</td>
                      <td className="px-4 py-3 text-right tabular-nums">
                        {formatBultos(v.totalBultos)}
                      </td>
                      <td className="px-4 py-3 text-right font-bold tabular-nums">
                        {formatCOP(v.total)}
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums font-medium text-amber-700">
                        {v.saldoPendiente > 0 ? formatCOP(v.saldoPendiente) : '—'}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                            v.estado === 'ACTIVA'
                              ? 'bg-emerald-100 text-emerald-800'
                              : v.estado === 'ANULADA'
                                ? 'bg-red-100 text-red-700'
                                : 'bg-amber-100 text-amber-800'
                          }`}
                        >
                          {v.estado}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center justify-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setDetalleModal(v)}
                            className="rounded border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-100"
                            title="Ver detalle"
                          >
                            <Eye className="h-3.5 w-3.5" />
                          </button>
                          {(v.estado === 'ACTIVA' || v.estado === 'DEVUELTA_PARCIAL') &&
                            sesionAbierta && (
                              <button
                                type="button"
                                onClick={() => abrirModalDevolucion(v)}
                                className="inline-flex items-center gap-1 rounded border border-amber-300 bg-amber-50 px-2 py-1 text-xs font-medium text-amber-800 hover:bg-amber-100"
                                title="Registrar devolución parcial o total"
                              >
                                <RotateCcw className="h-3 w-3" />
                                Devolver
                              </button>
                            )}
                          {v.estado !== 'ANULADA' && sesionAbierta && (
                            <button
                              type="button"
                              onClick={() => {
                                setAnulacionTarget({
                                  tipo: 'VENTA',
                                  id: v.id,
                                  consecutivo: v.consecutivo,
                                });
                                setMotivoAnulacion('');
                              }}
                              className="rounded border border-red-200 p-1.5 text-red-600 hover:bg-red-50"
                              title="Anular venta"
                            >
                              <Ban className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                  {ventas.length === 0 && (
                    <tr>
                      <td colSpan={10} className="px-5 py-8 text-center text-slate-500">
                        No hay ventas registradas todavía.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        ) : (
          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                  <tr>
                    <th className="px-4 py-3">Nota DV</th>
                    <th className="px-4 py-3">Venta Origen</th>
                    <th className="px-4 py-3">Cliente</th>
                    <th className="px-4 py-3 text-right">Total Devuelto</th>
                    <th className="px-4 py-3 text-right">A Cartera</th>
                    <th className="px-4 py-3 text-right">Reembolso Caja</th>
                    <th className="px-4 py-3">Estado</th>
                    <th className="px-4 py-3 text-center">Acción</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {devoluciones.map((dv) => (
                    <tr
                      key={dv.id}
                      className={`hover:bg-slate-50 ${dv.estado === 'ANULADA' ? 'opacity-50' : ''}`}
                    >
                      <td className="px-4 py-3 font-mono text-xs font-bold">{dv.consecutivo}</td>
                      <td className="px-4 py-3 font-mono text-xs">{dv.venta?.consecutivo}</td>
                      <td className="px-4 py-3">{dv.venta?.cliente?.nombre || '—'}</td>
                      <td className="px-4 py-3 text-right font-bold tabular-nums">
                        {formatCOP(dv.totalDevuelto)}
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums text-amber-700">
                        {formatCOP(dv.montoAplicadoCartera)}
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums text-red-700">
                        {formatCOP(dv.montoReembolsadoCaja)}
                      </td>
                      <td className="px-4 py-3 text-xs font-semibold">{dv.estado}</td>
                      <td className="px-4 py-3 text-center">
                        {dv.estado === 'ACTIVA' && sesionAbierta && (
                          <button
                            type="button"
                            onClick={() => {
                              setAnulacionTarget({
                                tipo: 'DEVOLUCION',
                                id: dv.id,
                                consecutivo: dv.consecutivo,
                              });
                              setMotivoAnulacion('');
                            }}
                            className="inline-flex items-center gap-1 rounded border border-red-200 px-2 py-1 text-xs text-red-600 hover:bg-red-50"
                          >
                            <Ban className="h-3 w-3" />
                            Anular
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                  {devoluciones.length === 0 && (
                    <tr>
                      <td colSpan={8} className="px-5 py-8 text-center text-slate-500">
                        Sin notas de devolución registradas.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>

      {/* MODAL DETALLE VENTA */}
      <Modal
        abierto={Boolean(detalleModal)}
        titulo={`Detalle de Venta ${detalleModal?.consecutivo || ''}`}
        maxWidthClass="max-w-2xl"
        onCerrar={() => setDetalleModal(null)}
      >
        {detalleModal && (
          <div className="space-y-4 text-xs">
            <div className="grid grid-cols-2 gap-3 rounded-lg bg-slate-50 p-3 sm:grid-cols-4">
              <div>
                <span className="text-slate-500">Cliente:</span>
                <div className="font-bold text-slate-900">{detalleModal.cliente?.nombre}</div>
              </div>
              <div>
                <span className="text-slate-500">Modalidad:</span>
                <div className="font-semibold">{detalleModal.modalidadPago}</div>
              </div>
              <div>
                <span className="text-slate-500">Abono Inicial:</span>
                <div className="font-semibold">{formatCOP(detalleModal.abonoInicial)}</div>
              </div>
              <div>
                <span className="text-slate-500">Saldo Pendiente:</span>
                <div className="font-bold text-amber-700">
                  {formatCOP(detalleModal.saldoPendiente)}
                </div>
              </div>
            </div>

            <table className="w-full text-left border border-slate-200">
              <thead className="bg-slate-100 uppercase text-slate-600">
                <tr>
                  <th className="px-3 py-2">Producto</th>
                  <th className="px-3 py-2 text-right">Vendidos</th>
                  <th className="px-3 py-2 text-right">Devueltos</th>
                  <th className="px-3 py-2 text-right">Precio Unit.</th>
                  <th className="px-3 py-2 text-right">Subtotal</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {detalleModal.detalles.map((d) => (
                  <tr key={d.id}>
                    <td className="px-3 py-2 font-medium">{d.producto?.nombre}</td>
                    <td className="px-3 py-2 text-right tabular-nums">
                      {formatBultos(d.cantidadBultos)}
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums text-amber-700">
                      {formatBultos(d.cantidadDevuelta)}
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums">
                      {formatCOP(d.precioUnitario)}
                    </td>
                    <td className="px-3 py-2 text-right font-bold tabular-nums">
                      {formatCOP(d.subtotal)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Modal>

      {/* MODAL DEVOLUCIÓN DE VENTA (DV) */}
      <Modal
        abierto={Boolean(ventaDevolver)}
        titulo={`Registrar Devolución (DV) — Origen ${ventaDevolver?.consecutivo || ''}`}
        maxWidthClass="max-w-2xl"
        onCerrar={() => setVentaDevolver(null)}
      >
        {ventaDevolver && (
          <form onSubmit={handleConfirmarDevolucion} className="space-y-4 text-sm">
            <p className="text-xs text-slate-600">
              Los bultos reingresan al inventario a su costo histórico original. El valor devuelto
              reduce primero el saldo pendiente de la factura y reembolsa cualquier excedente desde
              Caja.
            </p>

            <div className="space-y-2">
              {ventaDevolver.detalles.map((d) => (
                <div
                  key={d.id}
                  className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 p-3"
                >
                  <div>
                    <div className="font-semibold text-slate-900">{d.producto?.nombre}</div>
                    <div className="text-xs text-slate-500">
                      Disponible para devolver:{' '}
                      <strong>{formatBultos(d.cantidadDisponibleDevolver)} bultos</strong>
                    </div>
                  </div>
                  <div className="w-36">
                    <label className="block text-[11px] text-slate-600">Bultos a devolver</label>
                    <input
                      type="number"
                      min="0"
                      max={d.cantidadDisponibleDevolver}
                      step="0.01"
                      disabled={d.cantidadDisponibleDevolver <= 0}
                      value={cantidadesDevolver[d.id] || '0'}
                      onChange={(e) =>
                        setCantidadesDevolver({ ...cantidadesDevolver, [d.id]: e.target.value })
                      }
                      className="mt-1 w-full rounded border border-slate-300 px-2.5 py-1.5 text-sm tabular-nums"
                    />
                  </div>
                </div>
              ))}
            </div>

            <div className="grid grid-cols-3 gap-2 rounded-lg bg-slate-900 p-3 text-xs text-white">
              <div>
                <span className="text-slate-400">Valor Devuelto</span>
                <div className="font-bold tabular-nums">
                  {formatCOP(simulacionDevolucion.totalDevuelto)}
                </div>
              </div>
              <div>
                <span className="text-slate-400">Acredita Cartera</span>
                <div className="font-bold tabular-nums text-amber-400">
                  {formatCOP(simulacionDevolucion.aCartera)}
                </div>
              </div>
              <div>
                <span className="text-slate-400">Reembolso Caja</span>
                <div className="font-bold tabular-nums text-red-400">
                  {formatCOP(simulacionDevolucion.aCaja)}
                </div>
              </div>
            </div>

            {simulacionDevolucion.aCaja > 0 && (
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Medio de Reembolso desde Caja *
                </label>
                <select
                  value={medioReembolsoDev}
                  onChange={(e) => setMedioReembolsoDev(e.target.value as MedioPago)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                >
                  <option value="EFECTIVO">EFECTIVO</option>
                  <option value="TRANSFERENCIA">TRANSFERENCIA</option>
                </select>
              </div>
            )}

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Motivo de la Devolución *
              </label>
              <input
                type="text"
                required
                minLength={5}
                value={motivoDevolucion}
                onChange={(e) => setMotivoDevolucion(e.target.value)}
                placeholder="Ej. Cliente devolvió bultos por tamaño / calidad..."
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setVentaDevolver(null)}
                className="rounded-lg border border-slate-300 px-4 py-2 text-sm text-slate-700"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={procesandoDev || simulacionDevolucion.totalDevuelto <= 0}
                className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
              >
                {procesandoDev ? 'Procesando...' : 'Confirmar Devolución (DV)'}
              </button>
            </div>
          </form>
        )}
      </Modal>

      {/* MODAL ANULACIÓN */}
      <Modal
        abierto={Boolean(anulacionTarget)}
        titulo={`Anular ${anulacionTarget?.consecutivo || ''}`}
        onCerrar={() => setAnulacionTarget(null)}
      >
        <form onSubmit={handleConfirmarAnulacion} className="space-y-4">
          <p className="text-xs text-slate-600">
            Esta acción es irreversible y quedará registrada en Auditoría restaurando existencias,
            saldos y Caja.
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
              placeholder="Describa por qué se anula el documento..."
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setAnulacionTarget(null)}
              className="rounded-lg border border-slate-300 px-4 py-2 text-sm text-slate-700"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={procesandoAnulacion}
              className="rounded-lg bg-red-600 px-4 py-2 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-50"
            >
              {procesandoAnulacion ? 'Anulando...' : 'Confirmar Anulación'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

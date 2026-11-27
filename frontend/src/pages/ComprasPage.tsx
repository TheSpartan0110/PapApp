import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, Ban, Banknote, Eye, Plus, ShoppingCart, Trash2 } from 'lucide-react';
import { apiRequest } from '../api/client';
import { Modal } from '../components/Modal';
import {
  Compra,
  EstadoCajaActualResponse,
  MedioPago,
  ModalidadPago,
  Producto,
  Proveedor,
  RubroCostoCompra,
} from '../types/api';
import { formatBultos, formatCOP, formatFechaHora } from '../utils/format';

interface LineaCompraForm {
  productoId: string;
  cantidadBultos: string;
  precioUnitarioPapa: string;
  descuento: string;
}

interface RubroPagoInmediatoForm {
  pagarAhora: boolean;
  medioPago: MedioPago;
  referenciaPago: string;
}

function sumarDiasFechaIso(fechaIso: string, dias: number): string {
  const d = new Date(`${fechaIso}T00:00:00.000Z`);
  d.setUTCDate(d.getUTCDate() + dias);
  return d.toISOString().slice(0, 10);
}

export function ComprasPage() {
  const [compras, setCompras] = useState<Compra[]>([]);
  const [proveedores, setProveedores] = useState<Proveedor[]>([]);
  const [productos, setProductos] = useState<Producto[]>([]);
  const [cajaActual, setCajaActual] = useState<EstadoCajaActualResponse | null>(null);

  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [mensaje, setMensaje] = useState<string | null>(null);

  // Filtros listado
  const [filtroProveedor, setFiltroProveedor] = useState('');
  const [soloCostosPendientes, setSoloCostosPendientes] = useState(false);

  // Modal Nueva Compra
  const [modalNueva, setModalNueva] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const [proveedorId, setProveedorId] = useState('');
  const [modalidadPago, setModalidadPago] = useState<ModalidadPago>('CONTADO');
  const [medioPagoInicial, setMedioPagoInicial] = useState<MedioPago>('EFECTIVO');
  const [referenciaPagoInicial, setReferenciaPagoInicial] = useState('');
  const [fechaVencimiento, setFechaVencimiento] = useState('');
  const [abonoInicialProveedor, setAbonoInicialProveedor] = useState('0');
  const [costoLavada, setCostoLavada] = useState('0');
  const [costoFlete, setCostoFlete] = useState('0');
  const [costoDescargue, setCostoDescargue] = useState('0');
  const [pagoInmediato, setPagoInmediato] = useState<
    Record<RubroCostoCompra, RubroPagoInmediatoForm>
  >({
    LAVADA: { pagarAhora: false, medioPago: 'EFECTIVO', referenciaPago: '' },
    FLETE: { pagarAhora: false, medioPago: 'EFECTIVO', referenciaPago: '' },
    DESCARGUE: { pagarAhora: false, medioPago: 'EFECTIVO', referenciaPago: '' },
  });
  const [lineas, setLineas] = useState<LineaCompraForm[]>([
    { productoId: '', cantidadBultos: '10', precioUnitarioPapa: '', descuento: '0' },
  ]);
  const [observaciones, setObservaciones] = useState('');

  // Modal Detalle y Modal Pagar Rubro
  const [detalleCompraModal, setDetalleCompraModal] = useState<Compra | null>(null);
  const [compraPagarRubro, setCompraPagarRubro] = useState<Compra | null>(null);
  const [rubroSeleccionado, setRubroSeleccionado] = useState<RubroCostoCompra>('FLETE');
  const [montoRubroPagar, setMontoRubroPagar] = useState('');
  const [medioRubroPagar, setMedioRubroPagar] = useState<MedioPago>('EFECTIVO');
  const [refRubroPagar, setRefRubroPagar] = useState('');
  const [obsRubroPagar, setObsRubroPagar] = useState('');
  const [pagandoRubro, setPagandoRubro] = useState(false);

  // Modal Anulación Compra
  const [compraAnular, setCompraAnular] = useState<Compra | null>(null);
  const [motivoAnularCompra, setMotivoAnularCompra] = useState('');
  const [anulandoCompra, setAnulandoCompra] = useState(false);

  const cargarDatos = useCallback(async () => {
    setCargando(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (filtroProveedor) params.set('proveedorId', filtroProveedor);
      if (soloCostosPendientes) params.set('soloCostosPendientes', 'true');

      const [resCompras, resProvs, resProds, resCaja] = await Promise.all([
        apiRequest<{ items: Compra[] }>(`/api/compras?${params.toString()}`),
        apiRequest<{ items: Proveedor[] }>('/api/proveedores?activo=true'),
        apiRequest<{ items: Producto[] }>('/api/productos?activo=true'),
        apiRequest<EstadoCajaActualResponse>('/api/caja/sesion-actual'),
      ]);

      setCompras(resCompras.items);
      setProveedores(resProvs.items);
      setProductos(resProds.items);
      setCajaActual(resCaja);

      if (!proveedorId && resProvs.items.length > 0) {
        setProveedorId(resProvs.items[0].id);
      }
      if (!fechaVencimiento && resCaja.fechaSugeridaHoy) {
        setFechaVencimiento(sumarDiasFechaIso(resCaja.fechaSugeridaHoy, 15));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error cargando módulo de compras');
    } finally {
      setCargando(false);
    }
  }, [filtroProveedor, soloCostosPendientes, proveedorId, fechaVencimiento]);

  useEffect(() => {
    void cargarDatos();
  }, [cargarDatos]);

  // Previsualización en tiempo real del Costo Integral por línea
  const simulacion = useMemo(() => {
    const lavada = Math.max(0, Number(costoLavada || 0));
    const flete = Math.max(0, Number(costoFlete || 0));
    const descargue = Math.max(0, Number(costoDescargue || 0));
    const totalAdicionales = lavada + flete + descargue;

    const totalBultos = lineas.reduce(
      (acc, l) => acc + Math.max(0, Number(l.cantidadBultos || 0)),
      0,
    );

    let totalPapaProveedor = 0;
    const filas = lineas.map((l) => {
      const bultos = Math.max(0, Number(l.cantidadBultos || 0));
      const precio = Math.max(0, Number(l.precioUnitarioPapa || 0));
      const desc = Math.max(0, Number(l.descuento || 0));
      const netoPapa = Math.max(0, bultos * precio - desc);
      totalPapaProveedor += netoPapa;

      const prorrateo = totalBultos > 0 ? (totalAdicionales * bultos) / totalBultos : 0;
      const unitarioIntegral = bultos > 0 ? (netoPapa + prorrateo) / bultos : 0;

      return {
        bultos,
        netoPapa,
        prorrateo,
        unitarioIntegral,
      };
    });

    const totalCostoIntegral = totalPapaProveedor + totalAdicionales;
    return {
      totalBultos,
      totalAdicionales,
      totalPapaProveedor,
      totalCostoIntegral,
      filas,
    };
  }, [lineas, costoLavada, costoFlete, costoDescargue]);

  const abrirModalNuevaCompra = () => {
    setError(null);
    setMensaje(null);
    setLineas([
      {
        productoId: productos[0]?.id || '',
        cantidadBultos: '20',
        precioUnitarioPapa: '',
        descuento: '0',
      },
    ]);
    setCostoLavada('0');
    setCostoFlete('0');
    setCostoDescargue('0');
    setAbonoInicialProveedor('0');
    setReferenciaPagoInicial('');
    setObservaciones('');
    setPagoInmediato({
      LAVADA: { pagarAhora: false, medioPago: 'EFECTIVO', referenciaPago: '' },
      FLETE: { pagarAhora: false, medioPago: 'EFECTIVO', referenciaPago: '' },
      DESCARGUE: { pagarAhora: false, medioPago: 'EFECTIVO', referenciaPago: '' },
    });
    setModalNueva(true);
  };

  const handleGuardarCompra = async (e: React.FormEvent) => {
    e.preventDefault();
    setGuardando(true);
    setError(null);
    try {
      const montosRubro: Record<RubroCostoCompra, number> = {
        LAVADA: Number(costoLavada || 0),
        FLETE: Number(costoFlete || 0),
        DESCARGUE: Number(costoDescargue || 0),
      };

      const pagosCostosInmediatos = (['LAVADA', 'FLETE', 'DESCARGUE'] as RubroCostoCompra[])
        .filter((r) => pagoInmediato[r].pagarAhora && montosRubro[r] > 0)
        .map((r) => ({
          rubro: r,
          monto: montosRubro[r],
          medioPago: pagoInmediato[r].medioPago,
          referenciaPago: pagoInmediato[r].referenciaPago.trim() || null,
        }));

      const payload = {
        proveedorId,
        modalidadPago,
        medioPagoInicial:
          modalidadPago === 'CONTADO' || Number(abonoInicialProveedor || 0) > 0
            ? medioPagoInicial
            : null,
        referenciaPagoInicial: referenciaPagoInicial.trim() || null,
        fechaVencimiento: modalidadPago === 'CREDITO' ? fechaVencimiento : null,
        abonoInicialProveedor:
          modalidadPago === 'CREDITO' ? Number(abonoInicialProveedor || 0) : 0,
        costoLavada: montosRubro.LAVADA,
        costoFlete: montosRubro.FLETE,
        costoDescargue: montosRubro.DESCARGUE,
        pagosCostosInmediatos,
        detalles: lineas.map((l) => ({
          productoId: l.productoId,
          cantidadBultos: Number(l.cantidadBultos),
          precioUnitarioPapa: Number(l.precioUnitarioPapa),
          descuento: Number(l.descuento || 0),
        })),
        observaciones: observaciones.trim() || null,
      };

      const res = await apiRequest<{ compra: Compra }>('/api/compras', {
        method: 'POST',
        body: JSON.stringify(payload),
      });

      setModalNueva(false);
      setMensaje(
        `Compra ${res.compra.consecutivo} registrada e ingresada a inventario por ${formatCOP(res.compra.totalCostoIntegral)}.`,
      );
      await cargarDatos();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error registrando la compra');
    } finally {
      setGuardando(false);
    }
  };

  const abrirDetalleCompra = async (id: string) => {
    try {
      const res = await apiRequest<{ compra: Compra }>(`/api/compras/${id}`);
      setDetalleCompraModal(res.compra);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No fue posible cargar el detalle');
    }
  };

  const abrirModalPagarRubro = (c: Compra) => {
    setCompraPagarRubro(c);
    let sugerido: RubroCostoCompra = 'LAVADA';
    let pendiente = c.costoLavadaPendiente;
    if (pendiente <= 0 && c.costoFletePendiente > 0) {
      sugerido = 'FLETE';
      pendiente = c.costoFletePendiente;
    } else if (pendiente <= 0 && c.costoDescarguePendiente > 0) {
      sugerido = 'DESCARGUE';
      pendiente = c.costoDescarguePendiente;
    }
    setRubroSeleccionado(sugerido);
    setMontoRubroPagar(String(pendiente));
    setMedioRubroPagar('EFECTIVO');
    setRefRubroPagar('');
    setObsRubroPagar('');
  };

  const cambiarRubroEnModal = (nuevo: RubroCostoCompra) => {
    setRubroSeleccionado(nuevo);
    if (!compraPagarRubro) return;
    const mapaPend: Record<RubroCostoCompra, number> = {
      LAVADA: compraPagarRubro.costoLavadaPendiente,
      FLETE: compraPagarRubro.costoFletePendiente,
      DESCARGUE: compraPagarRubro.costoDescarguePendiente,
    };
    setMontoRubroPagar(String(mapaPend[nuevo]));
  };

  const handleConfirmarPagoRubro = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!compraPagarRubro) return;
    setPagandoRubro(true);
    setError(null);
    try {
      await apiRequest(`/api/compras/${compraPagarRubro.id}/costos-adicionales/pagar`, {
        method: 'POST',
        body: JSON.stringify({
          rubro: rubroSeleccionado,
          monto: Number(montoRubroPagar),
          medioPago: medioRubroPagar,
          referenciaPago: refRubroPagar.trim() || null,
          observaciones: obsRubroPagar.trim() || null,
        }),
      });
      setMensaje(
        `Desembolso de ${rubroSeleccionado} registrado en Caja (${compraPagarRubro.consecutivo}) sin duplicar gasto operativo.`,
      );
      setCompraPagarRubro(null);
      await cargarDatos();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error pagando rubro capitalizable');
    } finally {
      setPagandoRubro(false);
    }
  };

  const handleConfirmarAnularCompra = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!compraAnular) return;
    setAnulandoCompra(true);
    setError(null);
    try {
      await apiRequest(`/api/compras/${compraAnular.id}/anular`, {
        method: 'POST',
        body: JSON.stringify({ motivo: motivoAnularCompra.trim() }),
      });
      setMensaje(`Compra ${compraAnular.consecutivo} anulada y revertida en Kardex y Caja.`);
      setCompraAnular(null);
      setMotivoAnularCompra('');
      await cargarDatos();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No fue posible anular la compra');
    } finally {
      setAnulandoCompra(false);
    }
  };

  const sesionAbierta = cajaActual?.sesionAbierta ?? null;

  return (
    <div className="space-y-5">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h2 className="text-2xl font-bold text-slate-900">
            Compras y Costo Integral de Adquisición
          </h2>
          <p className="text-sm text-slate-600">
            Prorrateo automático de Lavada, Flete y Descargue por bultos sin doble conteo en gastos.
          </p>
        </div>

        <button
          type="button"
          disabled={!sesionAbierta}
          onClick={abrirModalNuevaCompra}
          className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
        >
          <Plus className="h-4 w-4" />
          Nueva Compra (CP)
        </button>
      </div>

      {!sesionAbierta && !cargando && (
        <div className="flex flex-col justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900 sm:flex-row sm:items-center">
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-5 w-5 text-amber-600 shrink-0" />
            <span>
              Para registrar compras o pagar fletes/lavadas debe abrir primero la{' '}
              <strong>Sesión de Caja</strong> de la jornada.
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
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
          {mensaje}
        </div>
      )}
      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </div>
      )}

      {/* Filtros */}
      <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:flex-row sm:items-center">
        <select
          value={filtroProveedor}
          onChange={(e) => setFiltroProveedor(e.target.value)}
          className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
        >
          <option value="">Todos los proveedores</option>
          {proveedores.map((p) => (
            <option key={p.id} value={p.id}>
              {p.nombre}
            </option>
          ))}
        </select>

        <label className="inline-flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
          <input
            type="checkbox"
            checked={soloCostosPendientes}
            onChange={(e) => setSoloCostosPendientes(e.target.checked)}
            className="rounded border-slate-300 text-amber-600"
          />
          Solo compras con Lavada / Flete / Descargue pendientes por pagar
        </label>
      </div>

      {/* Tabla de Compras */}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 text-xs uppercase text-slate-500">
              <tr>
                <th className="px-4 py-3">Consecutivo</th>
                <th className="px-4 py-3">Jornada</th>
                <th className="px-4 py-3">Proveedor</th>
                <th className="px-4 py-3">Modalidad</th>
                <th className="px-4 py-3 text-right">Bultos</th>
                <th className="px-4 py-3 text-right">Papa Prov.</th>
                <th className="px-4 py-3 text-right">Lav./Flete/Desc.</th>
                <th className="px-4 py-3 text-right">Costo Integral</th>
                <th className="px-4 py-3 text-right">Saldo Prov.</th>
                <th className="px-4 py-3 text-center">Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {compras.map((c) => (
                <tr
                  key={c.id}
                  className={`hover:bg-slate-50 ${c.estado === 'ANULADA' ? 'opacity-50' : ''}`}
                >
                  <td className="px-4 py-3 font-mono text-xs font-bold text-slate-900">
                    {c.consecutivo}
                  </td>
                  <td className="px-4 py-3 text-xs tabular-nums text-slate-600">
                    {c.fechaOperativa}
                  </td>
                  <td className="px-4 py-3 font-medium text-slate-900">
                    {c.proveedor?.nombre || '—'}
                  </td>
                  <td className="px-4 py-3">
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${
                        c.modalidadPago === 'CONTADO'
                          ? 'bg-emerald-100 text-emerald-800'
                          : 'bg-amber-100 text-amber-800'
                      }`}
                    >
                      {c.modalidadPago}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-right tabular-nums font-medium">
                    {formatBultos(c.totalBultos)}
                  </td>
                  <td className="px-4 py-3 text-right tabular-nums">
                    {formatCOP(c.totalPapaProveedor)}
                  </td>
                  <td className="px-4 py-3 text-right tabular-nums">
                    <div>{formatCOP(c.totalCostosAdicionales)}</div>
                    {c.totalCostosAdicionalesPendientes > 0 && (
                      <div className="text-[11px] font-semibold text-amber-700">
                        Pend: {formatCOP(c.totalCostosAdicionalesPendientes)}
                      </div>
                    )}
                  </td>
                  <td className="px-4 py-3 text-right font-bold tabular-nums text-slate-900">
                    {formatCOP(c.totalCostoIntegral)}
                  </td>
                  <td className="px-4 py-3 text-right tabular-nums text-red-700 font-medium">
                    {c.saldoPendienteProveedor > 0 ? formatCOP(c.saldoPendienteProveedor) : '—'}
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex items-center justify-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => void abrirDetalleCompra(c.id)}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100"
                      >
                        <Eye className="h-3.5 w-3.5" />
                        Ver
                      </button>

                      {c.estado === 'ACTIVA' &&
                        c.totalCostosAdicionalesPendientes > 0 &&
                        sesionAbierta && (
                          <button
                            type="button"
                            onClick={() => abrirModalPagarRubro(c)}
                            className="inline-flex items-center gap-1 rounded-lg bg-amber-500 px-2.5 py-1 text-xs font-semibold text-slate-950 hover:bg-amber-400"
                          >
                            <Banknote className="h-3.5 w-3.5" />
                            Pagar Rubro
                          </button>
                        )}

                      {c.estado === 'ACTIVA' && sesionAbierta && (
                        <button
                          type="button"
                          onClick={() => {
                            setCompraAnular(c);
                            setMotivoAnularCompra('');
                          }}
                          className="rounded-lg border border-red-200 p-1 text-red-600 hover:bg-red-50"
                          title="Anular compra"
                        >
                          <Ban className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
              {compras.length === 0 && (
                <tr>
                  <td colSpan={10} className="px-5 py-8 text-center text-slate-500">
                    {cargando ? 'Cargando compras...' : 'No hay compras registradas aún.'}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* MODAL NUEVA COMPRA */}
      <Modal
        abierto={modalNueva}
        titulo="Registrar Compra con Costo Integral (CP)"
        maxWidthClass="max-w-4xl"
        onCerrar={() => setModalNueva(false)}
      >
        <form onSubmit={handleGuardarCompra} className="space-y-5">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-semibold uppercase text-slate-600">
                Proveedor *
              </label>
              <select
                required
                value={proveedorId}
                onChange={(e) => setProveedorId(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                <option value="">Seleccione proveedor...</option>
                {proveedores.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.nombre}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold uppercase text-slate-600">
                Modalidad Proveedor *
              </label>
              <select
                value={modalidadPago}
                onChange={(e) => setModalidadPago(e.target.value as ModalidadPago)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                <option value="CONTADO">CONTADO (100% pagado hoy)</option>
                <option value="CREDITO">CRÉDITO (Cuenta por Pagar)</option>
              </select>
            </div>

            {modalidadPago === 'CONTADO' ? (
              <div>
                <label className="mb-1 block text-xs font-semibold uppercase text-slate-600">
                  Medio de Pago *
                </label>
                <select
                  value={medioPagoInicial}
                  onChange={(e) => setMedioPagoInicial(e.target.value as MedioPago)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                >
                  <option value="EFECTIVO">EFECTIVO</option>
                  <option value="TRANSFERENCIA">TRANSFERENCIA</option>
                </select>
              </div>
            ) : (
              <div>
                <label className="mb-1 block text-xs font-semibold uppercase text-slate-600">
                  Fecha Vencimiento *
                </label>
                <input
                  type="date"
                  required
                  value={fechaVencimiento}
                  onChange={(e) => setFechaVencimiento(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
            )}
          </div>

          {modalidadPago === 'CREDITO' && (
            <div className="grid grid-cols-1 gap-4 rounded-lg bg-amber-50/70 p-3 sm:grid-cols-3 border border-amber-200">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Abono Inicial Opcional (COP)
                </label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={abonoInicialProveedor}
                  onChange={(e) => setAbonoInicialProveedor(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm tabular-nums"
                />
              </div>
              {Number(abonoInicialProveedor || 0) > 0 && (
                <>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700">
                      Medio Pago Abono
                    </label>
                    <select
                      value={medioPagoInicial}
                      onChange={(e) => setMedioPagoInicial(e.target.value as MedioPago)}
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm"
                    >
                      <option value="EFECTIVO">EFECTIVO</option>
                      <option value="TRANSFERENCIA">TRANSFERENCIA</option>
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700">
                      Referencia Pago
                    </label>
                    <input
                      type="text"
                      value={referenciaPagoInicial}
                      onChange={(e) => setReferenciaPagoInicial(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm"
                    />
                  </div>
                </>
              )}
            </div>
          )}

          {/* Líneas de Productos */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <h4 className="text-sm font-bold text-slate-900">Líneas de Papa Comprada</h4>
              <button
                type="button"
                onClick={() =>
                  setLineas([
                    ...lineas,
                    { productoId: '', cantidadBultos: '1', precioUnitarioPapa: '', descuento: '0' },
                  ])
                }
                className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-100"
              >
                <Plus className="h-3.5 w-3.5" />
                Agregar Línea
              </button>
            </div>

            <div className="space-y-2">
              {lineas.map((l, idx) => (
                <div
                  key={idx}
                  className="grid grid-cols-1 gap-2 rounded-lg border border-slate-200 bg-slate-50 p-3 sm:grid-cols-12 sm:items-end"
                >
                  <div className="sm:col-span-4">
                    <label className="mb-1 block text-[11px] font-medium text-slate-600">
                      Producto *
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
                      {productos.map((prod) => (
                        <option key={prod.id} value={prod.id}>
                          {prod.nombre} ({prod.tipo})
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
                      className="w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs tabular-nums"
                    />
                  </div>

                  <div className="sm:col-span-2">
                    <label className="mb-1 block text-[11px] font-medium text-slate-600">
                      Precio / Bulto *
                    </label>
                    <input
                      type="number"
                      required
                      min="0"
                      step="0.01"
                      value={l.precioUnitarioPapa}
                      onChange={(e) => {
                        const copia = [...lineas];
                        copia[idx].precioUnitarioPapa = e.target.value;
                        setLineas(copia);
                      }}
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

                  <div className="sm:col-span-2 flex items-center justify-between gap-1">
                    <div>
                      <div className="text-[10px] text-slate-500">Costo Integral/Bulto</div>
                      <div className="text-xs font-bold tabular-nums text-emerald-700">
                        {formatCOP(simulacion.filas[idx]?.unitarioIntegral || 0)}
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
          </div>

          {/* Costos Adicionales Capitalizables */}
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-3">
            <div>
              <h4 className="text-sm font-bold text-slate-900">
                Costos Adicionales Capitalizables (Lavada, Flete y Descargue)
              </h4>
              <p className="text-xs text-slate-600">
                Se suman al costo del inventario. Marque "Desembolsar ahora" si ya salieron de Caja
                hoy, o déjelos sin marcar para pagarlos después.
              </p>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              {(
                [
                  { rubro: 'LAVADA' as const, label: 'Costo Lavada', val: costoLavada, set: setCostoLavada },
                  { rubro: 'FLETE' as const, label: 'Costo Flete', val: costoFlete, set: setCostoFlete },
                  {
                    rubro: 'DESCARGUE' as const,
                    label: 'Costo Descargue',
                    val: costoDescargue,
                    set: setCostoDescargue,
                  },
                ] as const
              ).map((item) => (
                <div
                  key={item.rubro}
                  className="rounded-lg border border-slate-200 bg-white p-3 space-y-2"
                >
                  <label className="block text-xs font-semibold text-slate-700">{item.label}</label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={item.val}
                    onChange={(e) => item.set(e.target.value)}
                    className="w-full rounded border border-slate-300 px-2.5 py-1.5 text-sm tabular-nums"
                  />
                  {Number(item.val || 0) > 0 && (
                    <div className="space-y-1.5 pt-1 border-t border-slate-100">
                      <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={pagoInmediato[item.rubro].pagarAhora}
                          onChange={(e) =>
                            setPagoInmediato({
                              ...pagoInmediato,
                              [item.rubro]: {
                                ...pagoInmediato[item.rubro],
                                pagarAhora: e.target.checked,
                              },
                            })
                          }
                          className="rounded border-slate-300 text-amber-600"
                        />
                        Desembolsar ahora desde Caja
                      </label>
                      {pagoInmediato[item.rubro].pagarAhora && (
                        <select
                          value={pagoInmediato[item.rubro].medioPago}
                          onChange={(e) =>
                            setPagoInmediato({
                              ...pagoInmediato,
                              [item.rubro]: {
                                ...pagoInmediato[item.rubro],
                                medioPago: e.target.value as MedioPago,
                              },
                            })
                          }
                          className="w-full rounded border border-slate-300 px-2 py-1 text-xs"
                        >
                          <option value="EFECTIVO">Efectivo</option>
                          <option value="TRANSFERENCIA">Transferencia</option>
                        </select>
                      )}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>

          {/* Resumen Totales */}
          <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl bg-slate-900 px-5 py-4 text-white">
            <div>
              <div className="text-xs text-slate-400">Total Bultos</div>
              <div className="text-lg font-bold tabular-nums">
                {formatBultos(simulacion.totalBultos)} bultos
              </div>
            </div>
            <div>
              <div className="text-xs text-slate-400">Neto Papa (Proveedor)</div>
              <div className="text-lg font-bold tabular-nums">
                {formatCOP(simulacion.totalPapaProveedor)}
              </div>
            </div>
            <div>
              <div className="text-xs text-slate-400">Costos Adicionales</div>
              <div className="text-lg font-bold tabular-nums text-amber-400">
                {formatCOP(simulacion.totalAdicionales)}
              </div>
            </div>
            <div>
              <div className="text-xs text-slate-400">Costo Integral Total</div>
              <div className="text-xl font-bold tabular-nums text-emerald-400">
                {formatCOP(simulacion.totalCostoIntegral)}
              </div>
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Observaciones</label>
            <input
              type="text"
              value={observaciones}
              onChange={(e) => setObservaciones(e.target.value)}
              placeholder="Placa camión, lote de referencia o notas del viaje..."
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setModalNueva(false)}
              className="rounded-lg border border-slate-300 px-4 py-2 text-sm text-slate-700"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={guardando}
              className="inline-flex items-center gap-2 rounded-lg bg-amber-500 px-5 py-2 text-sm font-bold text-slate-950 hover:bg-amber-400 disabled:opacity-60"
            >
              <ShoppingCart className="h-4 w-4" />
              {guardando ? 'Registrando...' : 'Confirmar Compra e Ingresar Stock'}
            </button>
          </div>
        </form>
      </Modal>

      {/* MODAL DETALLE DE COMPRA */}
      <Modal
        abierto={Boolean(detalleCompraModal)}
        titulo={`Detalle de Compra ${detalleCompraModal?.consecutivo || ''}`}
        maxWidthClass="max-w-3xl"
        onCerrar={() => setDetalleCompraModal(null)}
      >
        {detalleCompraModal && (
          <div className="space-y-4 text-sm">
            <div className="grid grid-cols-2 gap-3 rounded-lg bg-slate-50 p-3 text-xs sm:grid-cols-4">
              <div>
                <span className="text-slate-500">Proveedor:</span>
                <div className="font-bold text-slate-900">
                  {detalleCompraModal.proveedor?.nombre}
                </div>
              </div>
              <div>
                <span className="text-slate-500">Jornada:</span>
                <div className="font-semibold">{detalleCompraModal.fechaOperativa}</div>
              </div>
              <div>
                <span className="text-slate-500">Modalidad:</span>
                <div className="font-semibold">{detalleCompraModal.modalidadPago}</div>
              </div>
              <div>
                <span className="text-slate-500">Saldo Proveedor:</span>
                <div className="font-bold text-red-700">
                  {formatCOP(detalleCompraModal.saldoPendienteProveedor)}
                </div>
              </div>
            </div>

            <table className="w-full text-left text-xs border border-slate-200">
              <thead className="bg-slate-100 uppercase text-slate-600">
                <tr>
                  <th className="px-3 py-2">Producto</th>
                  <th className="px-3 py-2 text-right">Bultos</th>
                  <th className="px-3 py-2 text-right">Neto Papa</th>
                  <th className="px-3 py-2 text-right">Prorrateo Adic.</th>
                  <th className="px-3 py-2 text-right">Costo Unit. Integral</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {detalleCompraModal.detalles.map((d) => (
                  <tr key={d.id}>
                    <td className="px-3 py-2 font-medium text-slate-900">
                      {d.producto?.nombre || d.productoId}
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums">
                      {formatBultos(d.cantidadBultos)}
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums">
                      {formatCOP(d.subtotalNetoPapa)}
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums text-amber-700">
                      +{formatCOP(d.costoAdicionalProrrateado)}
                    </td>
                    <td className="px-3 py-2 text-right font-bold tabular-nums text-emerald-700">
                      {formatCOP(d.costoUnitarioIntegral)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>

            <div className="grid grid-cols-3 gap-2 text-xs">
              <div className="rounded border border-slate-200 p-2.5">
                <div className="text-slate-500">Lavada</div>
                <div className="font-semibold">{formatCOP(detalleCompraModal.costoLavada)}</div>
                <div className="text-[11px] text-slate-500">
                  Pagado: {formatCOP(detalleCompraModal.costoLavadaPagado)}
                </div>
              </div>
              <div className="rounded border border-slate-200 p-2.5">
                <div className="text-slate-500">Flete</div>
                <div className="font-semibold">{formatCOP(detalleCompraModal.costoFlete)}</div>
                <div className="text-[11px] text-slate-500">
                  Pagado: {formatCOP(detalleCompraModal.costoFletePagado)}
                </div>
              </div>
              <div className="rounded border border-slate-200 p-2.5">
                <div className="text-slate-500">Descargue</div>
                <div className="font-semibold">{formatCOP(detalleCompraModal.costoDescargue)}</div>
                <div className="text-[11px] text-slate-500">
                  Pagado: {formatCOP(detalleCompraModal.costoDescarguePagado)}
                </div>
              </div>
            </div>

            {detalleCompraModal.movimientosCaja && detalleCompraModal.movimientosCaja.length > 0 && (
              <div>
                <h5 className="mb-1.5 text-xs font-bold uppercase text-slate-600">
                  Desembolsos de Caja Vinculados
                </h5>
                <div className="space-y-1 text-xs">
                  {detalleCompraModal.movimientosCaja.map((mc) => (
                    <div
                      key={mc.id}
                      className="flex items-center justify-between rounded bg-slate-50 px-3 py-1.5"
                    >
                      <span>
                        {formatFechaHora(mc.fecha)} • <strong>{mc.categoria}</strong> ({mc.medioPago})
                      </span>
                      <span className="font-bold tabular-nums text-red-700">
                        -{formatCOP(mc.monto)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </Modal>

      {/* MODAL PAGAR RUBRO CAPITALIZABLE DIFERIDO */}
      <Modal
        abierto={Boolean(compraPagarRubro)}
        titulo={`Pagar Costo Capitalizable — ${compraPagarRubro?.consecutivo || ''}`}
        onCerrar={() => setCompraPagarRubro(null)}
      >
        {compraPagarRubro && (
          <form onSubmit={handleConfirmarPagoRubro} className="space-y-4">
            <p className="text-xs text-slate-600">
              Este desembolso resta dinero de la Sesión de Caja ABIERTA con naturaleza{' '}
              <code>COSTO_CAPITALIZABLE_COMPRA</code> (no duplica gasto operativo).
            </p>

            <div>
              <label className="mb-1 block text-sm font-medium text-slate-700">Rubro a Pagar</label>
              <select
                value={rubroSeleccionado}
                onChange={(e) => cambiarRubroEnModal(e.target.value as RubroCostoCompra)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                {compraPagarRubro.costoLavadaPendiente > 0 && (
                  <option value="LAVADA">
                    LAVADA (Pendiente: {formatCOP(compraPagarRubro.costoLavadaPendiente)})
                  </option>
                )}
                {compraPagarRubro.costoFletePendiente > 0 && (
                  <option value="FLETE">
                    FLETE (Pendiente: {formatCOP(compraPagarRubro.costoFletePendiente)})
                  </option>
                )}
                {compraPagarRubro.costoDescarguePendiente > 0 && (
                  <option value="DESCARGUE">
                    DESCARGUE (Pendiente: {formatCOP(compraPagarRubro.costoDescarguePendiente)})
                  </option>
                )}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-sm font-medium text-slate-700">Monto (COP) *</label>
                <input
                  type="number"
                  required
                  min="0.01"
                  step="0.01"
                  value={montoRubroPagar}
                  onChange={(e) => setMontoRubroPagar(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm tabular-nums"
                />
              </div>
              <div>
                <label className="mb-1 block text-sm font-medium text-slate-700">
                  Medio de Pago *
                </label>
                <select
                  value={medioRubroPagar}
                  onChange={(e) => setMedioRubroPagar(e.target.value as MedioPago)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                >
                  <option value="EFECTIVO">EFECTIVO</option>
                  <option value="TRANSFERENCIA">TRANSFERENCIA</option>
                </select>
              </div>
            </div>

            <div>
              <label className="mb-1 block text-sm font-medium text-slate-700">
                Referencia / Comprobante (opcional)
              </label>
              <input
                type="text"
                value={refRubroPagar}
                onChange={(e) => setRefRubroPagar(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label className="mb-1 block text-sm font-medium text-slate-700">Observación</label>
              <input
                type="text"
                value={obsRubroPagar}
                onChange={(e) => setObsRubroPagar(e.target.value)}
                placeholder="Ej. Pago coteros / transportador..."
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setCompraPagarRubro(null)}
                className="rounded-lg border border-slate-300 px-4 py-2 text-sm text-slate-700"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={pagandoRubro}
                className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-60"
              >
                {pagandoRubro ? 'Procesando...' : 'Registrar Desembolso'}
              </button>
            </div>
          </form>
        )}
      </Modal>

      {/* MODAL ANULAR COMPRA */}
      <Modal
        abierto={Boolean(compraAnular)}
        titulo={`Anular Compra ${compraAnular?.consecutivo || ''}`}
        onCerrar={() => setCompraAnular(null)}
      >
        <form onSubmit={handleConfirmarAnularCompra} className="space-y-4">
          <p className="text-xs text-slate-600">
            Retirará del inventario los bultos ingresados (si aún existen en stock) y revertirá los
            saldos de proveedor y Caja.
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
              value={motivoAnularCompra}
              onChange={(e) => setMotivoAnularCompra(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setCompraAnular(null)}
              className="rounded-lg border border-slate-300 px-4 py-2 text-sm text-slate-700"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={anulandoCompra}
              className="rounded-lg bg-red-600 px-4 py-2 text-sm font-semibold text-white hover:bg-red-700"
            >
              {anulandoCompra ? 'Anulando...' : 'Confirmar Anulación'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

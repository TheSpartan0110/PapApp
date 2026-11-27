import React, { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  Ban,
  Banknote,
  CheckCircle2,
  Eye,
  HandCoins,
  Landmark,
  Plus,
  RotateCcw,
} from 'lucide-react';
import { apiRequest } from '../api/client';
import { Modal } from '../components/Modal';
import {
  EstadoCajaActualResponse,
  MedioPagoPrestamo,
  Prestamo,
  SubtipoTerceroPrestamo,
  TipoPrestamo,
} from '../types/api';
import { formatCOP, formatFechaHora } from '../utils/format';

export function PrestamosPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const tabInicial =
    searchParams.get('tab') === 'por_pagar' ? ('POR_PAGAR' as const) : ('POR_COBRAR' as const);
  const [tab, setTab] = useState<TipoPrestamo>(tabInicial);

  const [prestamos, setPrestamos] = useState<Prestamo[]>([]);
  const [cajaActual, setCajaActual] = useState<EstadoCajaActualResponse | null>(null);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [mensaje, setMensaje] = useState<string | null>(null);

  // Modal Nuevo Préstamo
  const [modalNuevo, setModalNuevo] = useState(false);
  const [subtipo, setSubtipo] = useState<SubtipoTerceroPrestamo>('EMPLEADO');
  const [nombreTercero, setNombreTercero] = useState('');
  const [documento, setDocumento] = useState('');
  const [telefono, setTelefono] = useState('');
  const [montoPrincipal, setMontoPrincipal] = useState('');
  const [medioDesembolso, setMedioDesembolso] = useState<MedioPagoPrestamo>('EFECTIVO');
  const [refDesembolso, setRefDesembolso] = useState('');
  const [obsNuevo, setObsNuevo] = useState('');
  const [guardandoNuevo, setGuardandoNuevo] = useState(false);

  // Modal Registrar Pago / Cobro de Cuota
  const [prestamoCuota, setPrestamoCuota] = useState<Prestamo | null>(null);
  const [abonoCapital, setAbonoCapital] = useState('');
  const [montoIntereses, setMontoIntereses] = useState('0');
  const [medioCuota, setMedioCuota] = useState<MedioPagoPrestamo>('EFECTIVO');
  const [refCuota, setRefCuota] = useState('');
  const [obsCuota, setObsCuota] = useState('');
  const [guardandoCuota, setGuardandoCuota] = useState(false);

  // Modal Detalle e Historial de Cuotas
  const [prestamoDetalle, setPrestamoDetalle] = useState<Prestamo | null>(null);

  // Modal Reversión / Anulación
  const [accionReversion, setAccionReversion] = useState<{
    modo: 'CUOTA' | 'PRESTAMO';
    prestamoId: string;
    movId?: string;
    titulo: string;
  } | null>(null);
  const [motivoReversion, setMotivoReversion] = useState('');
  const [procesandoRev, setProcesandoRev] = useState(false);

  const cambiarTab = (nuevo: TipoPrestamo) => {
    setTab(nuevo);
    setSearchParams({ tab: nuevo === 'POR_PAGAR' ? 'por_pagar' : 'por_cobrar' });
    setError(null);
    setMensaje(null);
  };

  const cargarDatos = useCallback(async () => {
    setCargando(true);
    setError(null);
    try {
      const [resPrestamos, resCaja] = await Promise.all([
        apiRequest<{ items: Prestamo[] }>(`/api/prestamos?tipo=${tab}`),
        apiRequest<EstadoCajaActualResponse>('/api/caja/sesion-actual'),
      ]);
      setPrestamos(resPrestamos.items);
      setCajaActual(resCaja);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error cargando préstamos');
    } finally {
      setCargando(false);
    }
  }, [tab]);

  useEffect(() => {
    void cargarDatos();
  }, [cargarDatos]);

  const abrirModalNuevo = () => {
    setSubtipo(tab === 'POR_COBRAR' ? 'EMPLEADO' : 'BANCO');
    setNombreTercero('');
    setDocumento('');
    setTelefono('');
    setMontoPrincipal('');
    setMedioDesembolso('EFECTIVO');
    setRefDesembolso('');
    setObsNuevo('');
    setModalNuevo(true);
  };

  const handleCrearPrestamo = async (e: React.FormEvent) => {
    e.preventDefault();
    setGuardandoNuevo(true);
    setError(null);
    try {
      const res = await apiRequest<{ prestamo: Prestamo }>('/api/prestamos', {
        method: 'POST',
        body: JSON.stringify({
          tipo: tab,
          subtipoTercero: subtipo,
          nombreTercero: nombreTercero.trim(),
          documento: documento.trim() || null,
          telefono: telefono.trim() || null,
          montoPrincipal: Number(montoPrincipal),
          medioPagoDesembolso: medioDesembolso,
          referenciaPago: refDesembolso.trim() || null,
          observaciones: obsNuevo.trim() || null,
        }),
      });
      setModalNuevo(false);
      setMensaje(
        `Préstamo registrado para ${res.prestamo.nombreTercero} por ${formatCOP(res.prestamo.montoPrincipal)}.`,
      );
      await cargarDatos();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error creando préstamo');
    } finally {
      setGuardandoNuevo(false);
    }
  };

  const abrirModalCuota = (p: Prestamo) => {
    setPrestamoCuota(p);
    setAbonoCapital(String(p.saldoCapital));
    setMontoIntereses('0');
    setMedioCuota('EFECTIVO');
    setRefCuota('');
    setObsCuota('');
  };

  const handleRegistrarCuota = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!prestamoCuota) return;
    setGuardandoCuota(true);
    setError(null);
    try {
      const res = await apiRequest<{ prestamo: Prestamo }>(
        `/api/prestamos/${prestamoCuota.id}/pagos`,
        {
          method: 'POST',
          body: JSON.stringify({
            abonoCapital: Number(abonoCapital || 0),
            montoIntereses: Number(montoIntereses || 0),
            medioPago: medioCuota,
            referenciaPago: refCuota.trim() || null,
            observaciones: obsCuota.trim() || null,
          }),
        },
      );
      setPrestamoCuota(null);
      setMensaje(
        `Cuota registrada correctamente. Nuevo saldo de capital: ${formatCOP(res.prestamo.saldoCapital)}.`,
      );
      await cargarDatos();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error registrando pago/abono de préstamo');
    } finally {
      setGuardandoCuota(false);
    }
  };

  const handleConfirmarReversion = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!accionReversion) return;
    setProcesandoRev(true);
    setError(null);
    try {
      const url =
        accionReversion.modo === 'CUOTA'
          ? `/api/prestamos/${accionReversion.prestamoId}/movimientos/${accionReversion.movId}/revertir`
          : `/api/prestamos/${accionReversion.prestamoId}/anular`;

      const res = await apiRequest<{ prestamo: Prestamo }>(url, {
        method: 'POST',
        body: JSON.stringify({ motivo: motivoReversion.trim() }),
      });

      setMensaje(`${accionReversion.titulo} procesada exitosamente.`);
      setAccionReversion(null);
      setMotivoReversion('');
      if (prestamoDetalle && prestamoDetalle.id === res.prestamo.id) {
        setPrestamoDetalle(res.prestamo);
      }
      await cargarDatos();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No fue posible revertir/anular');
    } finally {
      setProcesandoRev(false);
    }
  };

  const sesionAbierta = cajaActual?.sesionAbierta ?? null;
  const activos = prestamos.filter((p) => p.estado === 'ACTIVO');
  const totalSaldoCapital = activos.reduce((acc, p) => acc + p.saldoCapital, 0);
  const totalIntereses = prestamos
    .filter((p) => p.estado !== 'ANULADO')
    .reduce((acc, p) => acc + p.totalInteresesAcumulados, 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h2 className="text-2xl font-bold text-slate-900">
            Gestión de Préstamos y Obligaciones Financieras
          </h2>
          <p className="text-sm text-slate-600">
            Control separado de Abono a Capital (deuda) vs. Intereses (ingreso/gasto financiero).
          </p>
        </div>

        <button
          type="button"
          disabled={!sesionAbierta}
          onClick={abrirModalNuevo}
          className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
        >
          <Plus className="h-4 w-4" />
          {tab === 'POR_COBRAR'
            ? 'Conceder Préstamo / Vale'
            : 'Registrar Obligación / Crédito'}
        </button>
      </div>

      {!sesionAbierta && !cargando && (
        <div className="flex items-center justify-between rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          <span className="flex items-center gap-2">
            <AlertTriangle className="h-5 w-5 text-amber-600" />
            Requiere una Sesión de Caja ABIERTA para desembolsar o registrar cuotas de préstamos.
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
      <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-3">
        <button
          type="button"
          onClick={() => cambiarTab('POR_COBRAR')}
          className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-medium ${
            tab === 'POR_COBRAR'
              ? 'bg-slate-900 text-white'
              : 'bg-white border border-slate-200 text-slate-700'
          }`}
        >
          <HandCoins className="h-4 w-4" />
          Préstamos Concedidos — Por Cobrar (Propietario / Empleados / Terceros)
        </button>

        <button
          type="button"
          onClick={() => cambiarTab('POR_PAGAR')}
          className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-medium ${
            tab === 'POR_PAGAR'
              ? 'bg-slate-900 text-white'
              : 'bg-white border border-slate-200 text-slate-700'
          }`}
        >
          <Landmark className="h-4 w-4" />
          Préstamos Recibidos — Por Pagar (Bancos / Socios / Prestamistas)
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

      {/* Resumen KPIs */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <span className="text-xs text-slate-500">Préstamos Activos</span>
          <div className="mt-1 text-2xl font-bold tabular-nums text-slate-900">
            {activos.length}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <span className="text-xs text-slate-500">
            {tab === 'POR_COBRAR' ? 'Saldo Capital por Cobrar' : 'Saldo Capital por Pagar'}
          </span>
          <div
            className={`mt-1 text-2xl font-bold tabular-nums ${
              tab === 'POR_COBRAR' ? 'text-blue-700' : 'text-red-700'
            }`}
          >
            {formatCOP(totalSaldoCapital)}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <span className="text-xs text-slate-500">
            {tab === 'POR_COBRAR'
              ? 'Intereses Cobrados Acumulados'
              : 'Gasto Financiero (Intereses Pagados)'}
          </span>
          <div className="mt-1 text-2xl font-bold tabular-nums text-amber-700">
            {formatCOP(totalIntereses)}
          </div>
        </div>
      </div>

      {/* Tabla de Préstamos */}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 text-xs uppercase text-slate-500">
              <tr>
                <th className="px-4 py-3">Tercero</th>
                <th className="px-4 py-3">Categoría</th>
                <th className="px-4 py-3 text-right">Principal</th>
                <th className="px-4 py-3 text-right">Saldo Capital</th>
                <th className="px-4 py-3 text-right">Intereses Acum.</th>
                <th className="px-4 py-3">Estado</th>
                <th className="px-4 py-3 text-center">Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {prestamos.map((p) => (
                <tr
                  key={p.id}
                  className={`hover:bg-slate-50 ${p.estado === 'ANULADO' ? 'opacity-45' : ''}`}
                >
                  <td className="px-4 py-3">
                    <div className="font-semibold text-slate-900">{p.nombreTercero}</div>
                    {p.documento && (
                      <div className="text-xs text-slate-500">Doc: {p.documento}</div>
                    )}
                  </td>
                  <td className="px-4 py-3 text-xs font-medium text-slate-700">
                    {p.subtipoTercero}
                  </td>
                  <td className="px-4 py-3 text-right tabular-nums">
                    {formatCOP(p.montoPrincipal)}
                  </td>
                  <td className="px-4 py-3 text-right font-bold tabular-nums text-slate-900">
                    {formatCOP(p.saldoCapital)}
                  </td>
                  <td className="px-4 py-3 text-right tabular-nums text-amber-700">
                    {formatCOP(p.totalInteresesAcumulados)}
                  </td>
                  <td className="px-4 py-3">
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                        p.estado === 'ACTIVO'
                          ? 'bg-amber-100 text-amber-800'
                          : p.estado === 'PAGADO'
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-red-100 text-red-700'
                      }`}
                    >
                      {p.estado}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex items-center justify-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setPrestamoDetalle(p)}
                        className="rounded border border-slate-200 p-1.5 text-slate-700 hover:bg-slate-100"
                        title="Ver historial de movimientos"
                      >
                        <Eye className="h-3.5 w-3.5" />
                      </button>

                      {p.estado === 'ACTIVO' && sesionAbierta && (
                        <button
                          type="button"
                          onClick={() => abrirModalCuota(p)}
                          className="inline-flex items-center gap-1 rounded bg-amber-500 px-2.5 py-1 text-xs font-semibold text-slate-950 hover:bg-amber-400"
                        >
                          <Banknote className="h-3.5 w-3.5" />
                          {tab === 'POR_COBRAR' ? 'Cobrar' : 'Pagar Cuota'}
                        </button>
                      )}

                      {p.estado !== 'ANULADO' && sesionAbierta && (
                        <button
                          type="button"
                          onClick={() => {
                            setAccionReversion({
                              modo: 'PRESTAMO',
                              prestamoId: p.id,
                              titulo: `Anulación de préstamo (${p.nombreTercero})`,
                            });
                            setMotivoReversion('');
                          }}
                          className="rounded border border-red-200 p-1.5 text-red-600 hover:bg-red-50"
                          title="Anular préstamo"
                        >
                          <Ban className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
              {prestamos.length === 0 && (
                <tr>
                  <td colSpan={7} className="px-5 py-8 text-center text-slate-500">
                    {cargando ? 'Cargando...' : 'No hay préstamos registrados en esta categoría.'}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* MODAL NUEVO PRÉSTAMO */}
      <Modal
        abierto={modalNuevo}
        titulo={
          tab === 'POR_COBRAR'
            ? 'Conceder Préstamo o Vale (Por Cobrar)'
            : 'Registrar Obligación Financiera (Por Pagar)'
        }
        onCerrar={() => setModalNuevo(false)}
      >
        <form onSubmit={handleCrearPrestamo} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-semibold uppercase text-slate-600">
                Tipo de Tercero *
              </label>
              <select
                value={subtipo}
                onChange={(e) => setSubtipo(e.target.value as SubtipoTerceroPrestamo)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                {tab === 'POR_COBRAR' ? (
                  <>
                    <option value="EMPLEADO">EMPLEADO / COTERO</option>
                    <option value="PROPIETARIO">PROPIETARIO</option>
                    <option value="TERCERO">TERCERO</option>
                  </>
                ) : (
                  <>
                    <option value="BANCO">BANCO</option>
                    <option value="SOCIO">SOCIO</option>
                    <option value="PRESTAMISTA">PRESTAMISTA</option>
                    <option value="TERCERO">TERCERO</option>
                  </>
                )}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold uppercase text-slate-600">
                Monto Principal (COP) *
              </label>
              <input
                type="number"
                required
                min="0.01"
                step="0.01"
                value={montoPrincipal}
                onChange={(e) => setMontoPrincipal(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm tabular-nums"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold uppercase text-slate-600">
              Nombre del Tercero / Entidad *
            </label>
            <input
              type="text"
              required
              value={nombreTercero}
              onChange={(e) => setNombreTercero(e.target.value)}
              placeholder={
                tab === 'POR_COBRAR' ? 'Ej. Juan Pérez (Cotero)' : 'Ej. Bancolombia Crédito Rotativo'
              }
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Documento / NIT
              </label>
              <input
                type="text"
                value={documento}
                onChange={(e) => setDocumento(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Medio de Desembolso *
              </label>
              <select
                value={medioDesembolso}
                onChange={(e) => setMedioDesembolso(e.target.value as MedioPagoPrestamo)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                <option value="EFECTIVO">EFECTIVO (Mueve Caja)</option>
                <option value="TRANSFERENCIA">TRANSFERENCIA (Mueve Caja)</option>
                {tab === 'POR_PAGAR' && (
                  <option value="EXTERNO_SIN_CAJA">
                    EXTERNO SIN CAJA (Desembolso directo externo)
                  </option>
                )}
              </select>
            </div>
          </div>

          <input
            type="text"
            value={obsNuevo}
            onChange={(e) => setObsNuevo(e.target.value)}
            placeholder="Observaciones o condiciones del préstamo..."
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setModalNuevo(false)}
              className="rounded-lg border border-slate-300 px-4 py-2 text-sm text-slate-700"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={guardandoNuevo}
              className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800"
            >
              {guardandoNuevo ? 'Registrando...' : 'Confirmar Préstamo'}
            </button>
          </div>
        </form>
      </Modal>

      {/* MODAL PAGO / COBRO DE CUOTA */}
      <Modal
        abierto={Boolean(prestamoCuota)}
        titulo={`${tab === 'POR_COBRAR' ? 'Registrar Cobro / Devolución' : 'Pagar Cuota de Obligación'} — ${prestamoCuota?.nombreTercero || ''}`}
        onCerrar={() => setPrestamoCuota(null)}
      >
        {prestamoCuota && (
          <form onSubmit={handleRegistrarCuota} className="space-y-4">
            <div className="rounded-lg bg-slate-50 p-3 text-xs text-slate-700 flex justify-between">
              <span>Saldo de Capital Vigente:</span>
              <strong className="tabular-nums text-slate-900">
                {formatCOP(prestamoCuota.saldoCapital)}
              </strong>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Abono a Capital (Reduce deuda) *
                </label>
                <input
                  type="number"
                  required
                  min="0"
                  max={prestamoCuota.saldoCapital}
                  step="0.01"
                  value={abonoCapital}
                  onChange={(e) => setAbonoCapital(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm tabular-nums"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Intereses / Costo Financiero
                </label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={montoIntereses}
                  onChange={(e) => setMontoIntereses(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm tabular-nums"
                />
              </div>
            </div>

            <div className="flex justify-between rounded-lg bg-slate-900 px-4 py-2.5 text-xs text-white">
              <span>Total Movimiento ({tab === 'POR_COBRAR' ? 'Ingresa a Caja' : 'Sale de Caja'}):</span>
              <strong className="tabular-nums text-amber-400">
                {formatCOP(Number(abonoCapital || 0) + Number(montoIntereses || 0))}
              </strong>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Medio de Pago *
              </label>
              <select
                value={medioCuota}
                onChange={(e) => setMedioCuota(e.target.value as MedioPagoPrestamo)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                <option value="EFECTIVO">EFECTIVO</option>
                <option value="TRANSFERENCIA">TRANSFERENCIA</option>
                {prestamoCuota.tipo === 'POR_PAGAR' && (
                  <option value="EXTERNO_SIN_CAJA">EXTERNO SIN CAJA</option>
                )}
              </select>
            </div>

            <input
              type="text"
              value={obsCuota}
              onChange={(e) => setObsCuota(e.target.value)}
              placeholder="Referencia u observación de la cuota..."
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setPrestamoCuota(null)}
                className="rounded-lg border border-slate-300 px-4 py-2 text-sm text-slate-700"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={guardandoCuota}
                className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800"
              >
                {guardandoCuota ? 'Procesando...' : 'Confirmar Cuota'}
              </button>
            </div>
          </form>
        )}
      </Modal>

      {/* MODAL HISTORIAL DE MOVIMIENTOS DEL PRÉSTAMO */}
      <Modal
        abierto={Boolean(prestamoDetalle)}
        titulo={`Historial de Movimientos — ${prestamoDetalle?.nombreTercero || ''}`}
        maxWidthClass="max-w-3xl"
        onCerrar={() => setPrestamoDetalle(null)}
      >
        {prestamoDetalle && (
          <div className="space-y-4 text-xs">
            <table className="w-full text-left border border-slate-200">
              <thead className="bg-slate-100 uppercase text-slate-600">
                <tr>
                  <th className="px-3 py-2">Fecha</th>
                  <th className="px-3 py-2">Tipo</th>
                  <th className="px-3 py-2">Medio</th>
                  <th className="px-3 py-2 text-right">Capital</th>
                  <th className="px-3 py-2 text-right">Intereses</th>
                  <th className="px-3 py-2 text-right">Total</th>
                  <th className="px-3 py-2 text-center">Acción</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(prestamoDetalle.movimientos ?? []).map((m) => (
                  <tr key={m.id} className={m.revertido ? 'opacity-45' : ''}>
                    <td className="px-3 py-2 tabular-nums">{formatFechaHora(m.fecha)}</td>
                    <td className="px-3 py-2 font-semibold">{m.tipoMovimiento}</td>
                    <td className="px-3 py-2">{m.medioPago}</td>
                    <td className="px-3 py-2 text-right tabular-nums">
                      {formatCOP(m.abonoCapital)}
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums text-amber-700">
                      {formatCOP(m.montoIntereses)}
                    </td>
                    <td className="px-3 py-2 text-right font-bold tabular-nums">
                      {formatCOP(m.montoTotal)}
                    </td>
                    <td className="px-3 py-2 text-center">
                      {m.tipoMovimiento === 'PAGO_CUOTA' &&
                      !m.revertido &&
                      prestamoDetalle.estado !== 'ANULADO' &&
                      sesionAbierta ? (
                        <button
                          type="button"
                          onClick={() => {
                            setAccionReversion({
                              modo: 'CUOTA',
                              prestamoId: prestamoDetalle.id,
                              movId: m.id,
                              titulo: 'Reversión de cuota de préstamo',
                            });
                            setMotivoReversion('');
                          }}
                          className="inline-flex items-center gap-1 rounded border border-red-200 px-2 py-0.5 text-red-600 hover:bg-red-50"
                        >
                          <RotateCcw className="h-3 w-3" />
                          Revertir
                        </button>
                      ) : m.revertido ? (
                        <span className="text-red-600 font-semibold">REVERTIDA</span>
                      ) : (
                        '—'
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Modal>

      {/* MODAL CONFIRMAR REVERSIÓN / ANULACIÓN */}
      <Modal
        abierto={Boolean(accionReversion)}
        titulo={accionReversion?.titulo || 'Revertir'}
        onCerrar={() => setAccionReversion(null)}
      >
        <form onSubmit={handleConfirmarReversion} className="space-y-4">
          <div>
            <label className="mb-1 block text-sm font-medium text-slate-700">
              Motivo Justificativo Obligatorio *
            </label>
            <input
              type="text"
              required
              minLength={5}
              autoFocus
              value={motivoReversion}
              onChange={(e) => setMotivoReversion(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setAccionReversion(null)}
              className="rounded-lg border border-slate-300 px-4 py-2 text-sm text-slate-700"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={procesandoRev}
              className="rounded-lg bg-red-600 px-4 py-2 text-sm font-semibold text-white hover:bg-red-700"
            >
              {procesandoRev ? 'Procesando...' : 'Confirmar'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

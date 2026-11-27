import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowDownCircle,
  ArrowUpCircle,
  Ban,
  Banknote,
  CheckCircle2,
  Eye,
  Landmark,
  Lock,
  Plus,
  Wallet,
} from 'lucide-react';
import { apiRequest } from '../api/client';
import { Modal } from '../components/Modal';
import {
  CategoriasCajaResponse,
  EstadoCajaActualResponse,
  MedioPago,
  MovimientoCaja,
  SesionCaja,
  TipoMovimientoCaja,
} from '../types/api';
import { formatCOP, formatFechaHora } from '../utils/format';

export function CajaPage() {
  const [estadoActual, setEstadoActual] = useState<EstadoCajaActualResponse | null>(null);
  const [categorias, setCategorias] = useState<CategoriasCajaResponse>({
    gastosOperativos: [],
    ingresosManuales: ['Otros Ingresos Operativos'],
  });
  const [movimientos, setMovimientos] = useState<MovimientoCaja[]>([]);
  const [sesiones, setSesiones] = useState<SesionCaja[]>([]);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [mensaje, setMensaje] = useState<string | null>(null);

  // Filtros de movimientos
  const [filtroTipo, setFiltroTipo] = useState<TipoMovimientoCaja | ''>('');
  const [filtroMedio, setFiltroMedio] = useState<MedioPago | ''>('');

  // Formulario de apertura
  const [fechaOperativa, setFechaOperativa] = useState('');
  const [saldoInicialEfectivo, setSaldoInicialEfectivo] = useState('0');
  const [saldoInicialTransferencia, setSaldoInicialTransferencia] = useState('0');
  const [observacionesApertura, setObservacionesApertura] = useState('');
  const [abriendo, setAbriendo] = useState(false);

  // Modal Gasto / Ingreso Manual
  const [modalManualTipo, setModalManualTipo] = useState<TipoMovimientoCaja | null>(null);
  const [manualCategoria, setManualCategoria] = useState('');
  const [manualMedio, setManualMedio] = useState<MedioPago>('EFECTIVO');
  const [manualMonto, setManualMonto] = useState('');
  const [manualRef, setManualRef] = useState('');
  const [manualObs, setManualObs] = useState('');
  const [guardandoManual, setGuardandoManual] = useState(false);

  // Modal Anular Movimiento Manual
  const [movAnular, setMovAnular] = useState<MovimientoCaja | null>(null);
  const [motivoAnularMov, setMotivoAnularMov] = useState('');
  const [anulandoMov, setAnulandoMov] = useState(false);

  // Modal Cierre Diario de Caja (CC)
  const [modalCerrar, setModalCerrar] = useState(false);
  const [realEfectivo, setRealEfectivo] = useState('0');
  const [realTransferencia, setRealTransferencia] = useState('0');
  const [obsCierre, setObsCierre] = useState('');
  const [cerrandoCaja, setCerrandoCaja] = useState(false);

  // Modal Inspeccionar Acta de Sesión
  const [detalleSesionModal, setDetalleSesionModal] = useState<{
    sesion: SesionCaja;
    movimientos: MovimientoCaja[];
  } | null>(null);

  const cargarCaja = useCallback(async () => {
    setCargando(true);
    setError(null);
    try {
      const movParams = new URLSearchParams();
      if (filtroTipo) movParams.set('tipo', filtroTipo);
      if (filtroMedio) movParams.set('medioPago', filtroMedio);

      const [resActual, resCats, resMovs, resSesiones] = await Promise.all([
        apiRequest<EstadoCajaActualResponse>('/api/caja/sesion-actual'),
        apiRequest<CategoriasCajaResponse>('/api/caja/categorias'),
        apiRequest<{ items: MovimientoCaja[] }>(`/api/caja/movimientos?${movParams.toString()}`),
        apiRequest<{ items: SesionCaja[] }>('/api/caja/sesiones?limite=20'),
      ]);

      setEstadoActual(resActual);
      setCategorias(resCats);
      setMovimientos(resMovs.items);
      setSesiones(resSesiones.items);

      if (!fechaOperativa) {
        setFechaOperativa(resActual.fechaSugeridaHoy);
      }
      if (resActual.ultimaCerrada) {
        setSaldoInicialEfectivo(
          String(
            resActual.ultimaCerrada.saldoRealEfectivo ??
              resActual.ultimaCerrada.saldoEsperadoEfectivo,
          ),
        );
        setSaldoInicialTransferencia(
          String(
            resActual.ultimaCerrada.saldoRealTransferencia ??
              resActual.ultimaCerrada.saldoEsperadoTransferencia,
          ),
        );
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error cargando información de caja');
    } finally {
      setCargando(false);
    }
  }, [filtroTipo, filtroMedio, fechaOperativa]);

  useEffect(() => {
    void cargarCaja();
  }, [cargarCaja]);

  const handleAbrirSesion = async (e: React.FormEvent) => {
    e.preventDefault();
    setAbriendo(true);
    setError(null);
    setMensaje(null);
    try {
      const res = await apiRequest<{ sesion: SesionCaja }>('/api/caja/sesiones/abrir', {
        method: 'POST',
        body: JSON.stringify({
          fechaOperativa,
          saldoInicialEfectivo: Number(saldoInicialEfectivo || 0),
          saldoInicialTransferencia: Number(saldoInicialTransferencia || 0),
          observacionesApertura: observacionesApertura.trim() || null,
        }),
      });
      setObservacionesApertura('');
      setMensaje(`Jornada de caja abierta correctamente para ${res.sesion.fechaOperativa}.`);
      await cargarCaja();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No fue posible abrir la sesión de caja');
    } finally {
      setAbriendo(false);
    }
  };

  const abrirModalManual = (tipo: TipoMovimientoCaja) => {
    setModalManualTipo(tipo);
    setManualCategoria(
      tipo === 'EGRESO'
        ? categorias.gastosOperativos[0] || 'Costales y Empaques'
        : categorias.ingresosManuales[0] || 'Otros Ingresos Operativos',
    );
    setManualMedio('EFECTIVO');
    setManualMonto('');
    setManualRef('');
    setManualObs('');
  };

  const handleGuardarManual = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!modalManualTipo) return;
    setGuardandoManual(true);
    setError(null);
    try {
      await apiRequest('/api/caja/movimientos', {
        method: 'POST',
        body: JSON.stringify({
          tipo: modalManualTipo,
          categoria: manualCategoria,
          medioPago: manualMedio,
          monto: Number(manualMonto),
          referenciaPago: manualRef.trim() || null,
          observaciones: manualObs.trim() || null,
        }),
      });
      setMensaje(
        `${modalManualTipo === 'EGRESO' ? 'Gasto operativo' : 'Ingreso operativo'} (${manualCategoria}) registrado en Caja.`,
      );
      setModalManualTipo(null);
      await cargarCaja();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error registrando movimiento manual');
    } finally {
      setGuardandoManual(false);
    }
  };

  const handleConfirmarAnularMov = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!movAnular) return;
    setAnulandoMov(true);
    setError(null);
    try {
      await apiRequest(`/api/caja/movimientos/${movAnular.id}/anular`, {
        method: 'POST',
        body: JSON.stringify({ motivo: motivoAnularMov.trim() }),
      });
      setMensaje('Movimiento manual anulado correctamente.');
      setMovAnular(null);
      setMotivoAnularMov('');
      await cargarCaja();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo anular el movimiento');
    } finally {
      setAnulandoMov(false);
    }
  };

  const sesion = estadoActual?.sesionAbierta ?? null;

  const abrirAsistenteCierre = () => {
    if (!sesion) return;
    setRealEfectivo(String(sesion.saldoEsperadoEfectivo));
    setRealTransferencia(String(sesion.saldoEsperadoTransferencia));
    setObsCierre('');
    setModalCerrar(true);
  };

  const arqueoEnVivo = useMemo(() => {
    if (!sesion) {
      return { diffEfec: 0, diffTransf: 0, hayDescuadre: false };
    }
    const rEfec = Number(realEfectivo || 0);
    const rTransf = Number(realTransferencia || 0);
    const diffEfec = Math.round((rEfec - sesion.saldoEsperadoEfectivo) * 100) / 100;
    const diffTransf = Math.round((rTransf - sesion.saldoEsperadoTransferencia) * 100) / 100;
    return {
      diffEfec,
      diffTransf,
      hayDescuadre: Math.abs(diffEfec) > 0.001 || Math.abs(diffTransf) > 0.001,
    };
  }, [sesion, realEfectivo, realTransferencia]);

  const handleConfirmarCierre = async (e: React.FormEvent) => {
    e.preventDefault();
    setCerrandoCaja(true);
    setError(null);
    try {
      const res = await apiRequest<{ sesion: SesionCaja }>('/api/caja/sesiones/cerrar', {
        method: 'POST',
        body: JSON.stringify({
          saldoRealEfectivo: Number(realEfectivo || 0),
          saldoRealTransferencia: Number(realTransferencia || 0),
          observacionesCierre: obsCierre.trim() || null,
        }),
      });
      setModalCerrar(false);
      setMensaje(
        `Jornada cerrada exitosamente con Acta ${res.sesion.consecutivoCierre}. El período ${res.sesion.fechaOperativa} quedó bloqueado de forma permanente.`,
      );
      await cargarCaja();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error ejecutando el cierre de caja');
    } finally {
      setCerrandoCaja(false);
    }
  };

  const abrirDetalleSesion = async (id: string) => {
    try {
      const res = await apiRequest<{ sesion: SesionCaja; movimientos: MovimientoCaja[] }>(
        `/api/caja/sesiones/${id}`,
      );
      setDetalleSesionModal(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error consultando acta de sesión');
    }
  };

  if (cargando && !estadoActual) {
    return <div className="text-sm text-slate-500">Consultando estado de caja...</div>;
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h2 className="text-2xl font-bold text-slate-900">
            Gestión de Caja, Gastos Operativos y Cierre Diario (CC)
          </h2>
          <p className="text-sm text-slate-600">
            Conciliación separada de Efectivo en gaveta y Transferencias, gastos categorizados y
            bloqueo de jornadas cerradas.
          </p>
        </div>

        {sesion && (
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => abrirModalManual('EGRESO')}
              className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2 text-xs font-semibold text-red-800 hover:bg-red-100"
            >
              <Plus className="h-4 w-4" />
              Gasto Operativo
            </button>
            <button
              type="button"
              onClick={() => abrirModalManual('INGRESO')}
              className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs font-semibold text-emerald-800 hover:bg-emerald-100"
            >
              <Plus className="h-4 w-4" />
              Otro Ingreso
            </button>
            <button
              type="button"
              onClick={abrirAsistenteCierre}
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-xs font-bold text-white hover:bg-slate-800"
            >
              <Lock className="h-4 w-4 text-amber-400" />
              Cerrar Caja (CC)
            </button>
          </div>
        )}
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

      {/* Estado de Sesión Actual o Formulario de Apertura */}
      {sesion ? (
        <div className="space-y-4">
          <div className="flex flex-col justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50/70 p-5 sm:flex-row sm:items-center">
            <div className="flex items-center gap-3">
              <CheckCircle2 className="h-7 w-7 text-emerald-600 shrink-0" />
              <div>
                <div className="flex items-center gap-2">
                  <span className="rounded-full bg-emerald-600 px-2.5 py-0.5 text-xs font-bold text-white">
                    CAJA ABIERTA
                  </span>
                  <span className="text-sm font-semibold text-slate-900">
                    Jornada Operativa: {sesion.fechaOperativa}
                  </span>
                </div>
                <p className="mt-0.5 text-xs text-slate-600">
                  Abierta el {formatFechaHora(sesion.fechaApertura)} por{' '}
                  <strong>{sesion.abiertaPor?.nombre || 'Administrador'}</strong>
                </p>
              </div>
            </div>

            <div className="text-right">
              <div className="text-xs font-medium text-slate-500">Total Consolidado Esperado</div>
              <div className="text-xl font-bold tabular-nums text-slate-900">
                {formatCOP(sesion.saldoEsperadoEfectivo + sesion.saldoEsperadoTransferencia)}
              </div>
            </div>
          </div>

          {/* Tarjetas Duales: Efectivo vs Transferencia */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <div className="flex items-center gap-2">
                  <Banknote className="h-5 w-5 text-emerald-600" />
                  <h3 className="font-semibold text-slate-900">Bolsa 1: Efectivo Físico (Gaveta)</h3>
                </div>
                <span className="text-lg font-bold tabular-nums text-emerald-700">
                  {formatCOP(sesion.saldoEsperadoEfectivo)}
                </span>
              </div>
              <dl className="mt-4 grid grid-cols-3 gap-3 text-sm">
                <div className="rounded-lg bg-slate-50 p-3">
                  <dt className="text-xs text-slate-500">Saldo Inicial</dt>
                  <dd className="mt-1 font-semibold tabular-nums text-slate-900">
                    {formatCOP(sesion.saldoInicialEfectivo)}
                  </dd>
                </div>
                <div className="rounded-lg bg-emerald-50/60 p-3">
                  <dt className="text-xs text-emerald-700">+ Entradas</dt>
                  <dd className="mt-1 font-semibold tabular-nums text-emerald-800">
                    {formatCOP(sesion.totalEntradasEfectivo)}
                  </dd>
                </div>
                <div className="rounded-lg bg-red-50/60 p-3">
                  <dt className="text-xs text-red-700">- Salidas</dt>
                  <dd className="mt-1 font-semibold tabular-nums text-red-800">
                    {formatCOP(sesion.totalSalidasEfectivo)}
                  </dd>
                </div>
              </dl>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <div className="flex items-center gap-2">
                  <Landmark className="h-5 w-5 text-blue-600" />
                  <h3 className="font-semibold text-slate-900">
                    Bolsa 2: Transferencias / Digitales
                  </h3>
                </div>
                <span className="text-lg font-bold tabular-nums text-blue-700">
                  {formatCOP(sesion.saldoEsperadoTransferencia)}
                </span>
              </div>
              <dl className="mt-4 grid grid-cols-3 gap-3 text-sm">
                <div className="rounded-lg bg-slate-50 p-3">
                  <dt className="text-xs text-slate-500">Saldo Inicial</dt>
                  <dd className="mt-1 font-semibold tabular-nums text-slate-900">
                    {formatCOP(sesion.saldoInicialTransferencia)}
                  </dd>
                </div>
                <div className="rounded-lg bg-emerald-50/60 p-3">
                  <dt className="text-xs text-emerald-700">+ Entradas</dt>
                  <dd className="mt-1 font-semibold tabular-nums text-emerald-800">
                    {formatCOP(sesion.totalEntradasTransferencia)}
                  </dd>
                </div>
                <div className="rounded-lg bg-red-50/60 p-3">
                  <dt className="text-xs text-red-700">- Salidas</dt>
                  <dd className="mt-1 font-semibold tabular-nums text-red-800">
                    {formatCOP(sesion.totalSalidasTransferencia)}
                  </dd>
                </div>
              </dl>
            </div>
          </div>
        </div>
      ) : (
        <form
          onSubmit={handleAbrirSesion}
          className="rounded-xl border border-amber-300 bg-white p-6 shadow-sm space-y-5"
        >
          <div className="flex items-start gap-3">
            <Wallet className="h-6 w-6 text-amber-600 shrink-0 mt-0.5" />
            <div>
              <h3 className="text-lg font-bold text-slate-900">Abrir Nueva Sesión de Caja</h3>
              <p className="text-sm text-slate-600">
                Abra la siguiente jornada operativa. Los saldos iniciales se toman automáticamente
                del Saldo Real declarado en el último cierre{' '}
                {estadoActual?.ultimaCerrada?.consecutivoCierre
                  ? `(${estadoActual.ultimaCerrada.consecutivoCierre})`
                  : ''}
                .
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-sm font-medium text-slate-700">
                Fecha Operativa (Jornada) *
              </label>
              <input
                type="date"
                required
                value={fechaOperativa}
                onChange={(e) => setFechaOperativa(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label className="mb-1 block text-sm font-medium text-slate-700">
                Saldo Inicial Efectivo (COP)
              </label>
              <input
                type="number"
                min="0"
                step="0.01"
                disabled={!estadoActual?.esPrimeraAperturaHistorica}
                value={saldoInicialEfectivo}
                onChange={(e) => setSaldoInicialEfectivo(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm tabular-nums disabled:bg-slate-100"
              />
              <span className="mt-1 block text-[11px] text-slate-500">
                {estadoActual?.esPrimeraAperturaHistorica
                  ? 'Primera apertura histórica.'
                  : 'Heredado del último cierre.'}
              </span>
            </div>

            <div>
              <label className="mb-1 block text-sm font-medium text-slate-700">
                Saldo Inicial Transferencias (COP)
              </label>
              <input
                type="number"
                min="0"
                step="0.01"
                disabled={!estadoActual?.esPrimeraAperturaHistorica}
                value={saldoInicialTransferencia}
                onChange={(e) => setSaldoInicialTransferencia(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm tabular-nums disabled:bg-slate-100"
              />
              <span className="mt-1 block text-[11px] text-slate-500">
                {estadoActual?.esPrimeraAperturaHistorica
                  ? 'Primera apertura histórica.'
                  : 'Heredado del último cierre.'}
              </span>
            </div>
          </div>

          <div>
            <label className="mb-1 block text-sm font-medium text-slate-700">
              Observaciones de Apertura (opcional)
            </label>
            <input
              type="text"
              value={observacionesApertura}
              onChange={(e) => setObservacionesApertura(e.target.value)}
              placeholder="Ej. Apertura jornada diaria..."
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={abriendo}
              className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-5 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-60"
            >
              <Wallet className="h-4 w-4" />
              {abriendo ? 'Abriendo Jornada...' : 'Abrir Sesión de Caja'}
            </button>
          </div>
        </form>
      )}

      {/* Movimientos de la Sesión Actual */}
      <div className="rounded-xl border border-slate-200 bg-white shadow-sm">
        <div className="flex flex-col justify-between gap-3 border-b border-slate-200 px-6 py-4 sm:flex-row sm:items-center">
          <h3 className="text-base font-semibold text-slate-900">
            Movimientos de la Jornada Actual ({movimientos.length})
          </h3>
          <div className="flex flex-wrap gap-2">
            <select
              value={filtroTipo}
              onChange={(e) => setFiltroTipo(e.target.value as TipoMovimientoCaja | '')}
              className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
            >
              <option value="">Ingresos y Egresos</option>
              <option value="INGRESO">Solo Ingresos</option>
              <option value="EGRESO">Solo Egresos</option>
            </select>
            <select
              value={filtroMedio}
              onChange={(e) => setFiltroMedio(e.target.value as MedioPago | '')}
              className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
            >
              <option value="">Efectivo y Transferencia</option>
              <option value="EFECTIVO">Solo Efectivo</option>
              <option value="TRANSFERENCIA">Solo Transferencia</option>
            </select>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 text-xs uppercase text-slate-500">
              <tr>
                <th className="px-4 py-3">Hora</th>
                <th className="px-4 py-3">Tipo</th>
                <th className="px-4 py-3">Categoría / Naturaleza</th>
                <th className="px-4 py-3">Medio</th>
                <th className="px-4 py-3 text-right">Monto</th>
                <th className="px-4 py-3">Detalle</th>
                <th className="px-4 py-3 text-center">Acción</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {movimientos.map((m) => (
                <tr
                  key={m.id}
                  className={`hover:bg-slate-50 ${m.estado === 'ANULADA' ? 'opacity-45' : ''}`}
                >
                  <td className="px-4 py-3 whitespace-nowrap tabular-nums text-xs text-slate-600">
                    {formatFechaHora(m.fecha)}
                  </td>
                  <td className="px-4 py-3">
                    {m.tipo === 'INGRESO' ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-semibold text-emerald-800">
                        <ArrowUpCircle className="h-3.5 w-3.5" />
                        Ingreso
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 rounded-full bg-red-100 px-2.5 py-0.5 text-xs font-semibold text-red-800">
                        <ArrowDownCircle className="h-3.5 w-3.5" />
                        Egreso
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    <div className="font-medium text-slate-900">{m.categoria}</div>
                    <div className="text-[11px] text-slate-500">{m.naturaleza}</div>
                  </td>
                  <td className="px-4 py-3">
                    <span
                      className={`rounded-md px-2 py-0.5 text-xs font-medium ${
                        m.medioPago === 'EFECTIVO'
                          ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                          : 'bg-blue-50 text-blue-700 border border-blue-200'
                      }`}
                    >
                      {m.medioPago}
                    </span>
                  </td>
                  <td
                    className={`px-4 py-3 text-right font-bold tabular-nums ${
                      m.tipo === 'INGRESO' ? 'text-emerald-700' : 'text-red-700'
                    }`}
                  >
                    {m.tipo === 'INGRESO' ? '+' : '-'}
                    {formatCOP(m.monto)}
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-600">
                    <div>{m.observaciones || '—'}</div>
                    {m.referenciaPago && (
                      <div className="font-mono text-[11px] text-slate-500">
                        Ref: {m.referenciaPago}
                      </div>
                    )}
                  </td>
                  <td className="px-4 py-3 text-center">
                    {m.estado === 'ACTIVA' && m.origenTipo === 'MANUAL_CAJA' && sesion ? (
                      <button
                        type="button"
                        onClick={() => {
                          setMovAnular(m);
                          setMotivoAnularMov('');
                        }}
                        className="inline-flex items-center gap-1 rounded border border-red-200 px-2 py-0.5 text-xs text-red-600 hover:bg-red-50"
                      >
                        <Ban className="h-3 w-3" />
                        Anular
                      </button>
                    ) : m.estado === 'ANULADA' ? (
                      <span className="text-xs font-semibold text-red-600">ANULADO</span>
                    ) : (
                      <span className="text-[11px] text-slate-400">Auto</span>
                    )}
                  </td>
                </tr>
              ))}
              {movimientos.length === 0 && (
                <tr>
                  <td colSpan={7} className="px-5 py-8 text-center text-slate-500">
                    No hay movimientos registrados en la sesión abierta actual.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Historial de Sesiones y Actas CC */}
      {sesiones.length > 0 && (
        <div className="rounded-xl border border-slate-200 bg-white shadow-sm">
          <div className="border-b border-slate-200 px-6 py-4">
            <h3 className="text-sm font-semibold text-slate-900">
              Historial de Jornadas y Actas de Cierre (CC)
            </h3>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-2.5">Acta CC</th>
                  <th className="px-4 py-2.5">Jornada</th>
                  <th className="px-4 py-2.5">Estado</th>
                  <th className="px-4 py-2.5 text-right">Real / Esp. Efectivo</th>
                  <th className="px-4 py-2.5 text-right">Dif. Efectivo</th>
                  <th className="px-4 py-2.5 text-right">Real / Esp. Transf.</th>
                  <th className="px-4 py-2.5 text-right">Dif. Transf.</th>
                  <th className="px-4 py-2.5 text-center">Inspeccionar</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {sesiones.map((s) => (
                  <tr key={s.id} className="hover:bg-slate-50">
                    <td className="px-4 py-2.5 font-mono font-bold text-slate-900">
                      {s.consecutivoCierre || '—'}
                    </td>
                    <td className="px-4 py-2.5 font-semibold text-slate-900">
                      {s.fechaOperativa}
                    </td>
                    <td className="px-4 py-2.5">
                      <span
                        className={`rounded-full px-2 py-0.5 font-medium ${
                          s.estado === 'ABIERTA'
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-slate-100 text-slate-700'
                        }`}
                      >
                        {s.estado}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 text-right tabular-nums">
                      <strong>
                        {formatCOP(s.saldoRealEfectivo ?? s.saldoEsperadoEfectivo)}
                      </strong>
                    </td>
                    <td
                      className={`px-4 py-2.5 text-right font-semibold tabular-nums ${
                        (s.diferenciaEfectivo ?? 0) === 0
                          ? 'text-slate-400'
                          : (s.diferenciaEfectivo ?? 0) > 0
                            ? 'text-emerald-700'
                            : 'text-red-700'
                      }`}
                    >
                      {s.diferenciaEfectivo !== null ? formatCOP(s.diferenciaEfectivo) : '—'}
                    </td>
                    <td className="px-4 py-2.5 text-right tabular-nums">
                      <strong>
                        {formatCOP(s.saldoRealTransferencia ?? s.saldoEsperadoTransferencia)}
                      </strong>
                    </td>
                    <td
                      className={`px-4 py-2.5 text-right font-semibold tabular-nums ${
                        (s.diferenciaTransferencia ?? 0) === 0
                          ? 'text-slate-400'
                          : (s.diferenciaTransferencia ?? 0) > 0
                            ? 'text-emerald-700'
                            : 'text-red-700'
                      }`}
                    >
                      {s.diferenciaTransferencia !== null
                        ? formatCOP(s.diferenciaTransferencia)
                        : '—'}
                    </td>
                    <td className="px-4 py-2.5 text-center">
                      <button
                        type="button"
                        onClick={() => void abrirDetalleSesion(s.id)}
                        className="inline-flex items-center gap-1 rounded border border-slate-200 px-2 py-1 text-slate-700 hover:bg-slate-100"
                      >
                        <Eye className="h-3.5 w-3.5" />
                        Ver
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* MODAL GASTO / INGRESO OPERATIVO MANUAL */}
      <Modal
        abierto={Boolean(modalManualTipo)}
        titulo={
          modalManualTipo === 'EGRESO'
            ? 'Registrar Gasto Operativo del Negocio'
            : 'Registrar Otro Ingreso Operativo'
        }
        onCerrar={() => setModalManualTipo(null)}
      >
        <form onSubmit={handleGuardarManual} className="space-y-4">
          <div>
            <label className="mb-1 block text-sm font-medium text-slate-700">Categoría *</label>
            <select
              required
              value={manualCategoria}
              onChange={(e) => setManualCategoria(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            >
              {(modalManualTipo === 'EGRESO'
                ? categorias.gastosOperativos
                : categorias.ingresosManuales
              ).map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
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
                autoFocus
                value={manualMonto}
                onChange={(e) => setManualMonto(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm tabular-nums"
              />
            </div>
            <div>
              <label className="mb-1 block text-sm font-medium text-slate-700">
                Medio de Pago *
              </label>
              <select
                value={manualMedio}
                onChange={(e) => setManualMedio(e.target.value as MedioPago)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                <option value="EFECTIVO">EFECTIVO</option>
                <option value="TRANSFERENCIA">TRANSFERENCIA</option>
              </select>
            </div>
          </div>

          <div>
            <label className="mb-1 block text-sm font-medium text-slate-700">
              Referencia / Soporte (opcional)
            </label>
            <input
              type="text"
              value={manualRef}
              onChange={(e) => setManualRef(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>

          <div>
            <label className="mb-1 block text-sm font-medium text-slate-700">
              Concepto / Observación{' '}
              {manualCategoria.startsWith('Otros') ? '*' : '(recomendado)'}
            </label>
            <input
              type="text"
              required={manualCategoria.startsWith('Otros')}
              value={manualObs}
              onChange={(e) => setManualObs(e.target.value)}
              placeholder="Ej. Compra de 100 costales nuevos / Pago jornalero..."
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setModalManualTipo(null)}
              className="rounded-lg border border-slate-300 px-4 py-2 text-sm text-slate-700"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={guardandoManual}
              className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800"
            >
              {guardandoManual ? 'Guardando...' : 'Confirmar Registro'}
            </button>
          </div>
        </form>
      </Modal>

      {/* MODAL CIERRE DIARIO DE CAJA (CC) */}
      <Modal
        abierto={modalCerrar}
        titulo={`Ejecutar Cierre Diario de Caja — Jornada ${sesion?.fechaOperativa || ''}`}
        maxWidthClass="max-w-2xl"
        onCerrar={() => setModalCerrar(false)}
      >
        {sesion && (
          <form onSubmit={handleConfirmarCierre} className="space-y-5">
            <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
              <strong>Atención:</strong> Una vez cerrada la sesión se emitirá el Acta{' '}
              <code>CC-######</code> y quedará bloqueado insertar o editar movimientos en la jornada{' '}
              <strong>{sesion.fechaOperativa}</strong>. La siguiente apertura arrancará con los
              saldos reales declarados aquí.
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              {/* Arqueo Efectivo */}
              <div className="rounded-xl border border-slate-200 p-4 space-y-3">
                <div className="text-sm font-bold text-slate-900">1. Arqueo Efectivo (Gaveta)</div>
                <div className="flex justify-between text-xs text-slate-600">
                  <span>Saldo Esperado Sistema:</span>
                  <strong className="tabular-nums">
                    {formatCOP(sesion.saldoEsperadoEfectivo)}
                  </strong>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Efectivo Físico Contado Real *
                  </label>
                  <input
                    type="number"
                    required
                    min="0"
                    step="0.01"
                    value={realEfectivo}
                    onChange={(e) => setRealEfectivo(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-bold tabular-nums"
                  />
                </div>
                <div
                  className={`rounded px-2.5 py-1.5 text-xs font-semibold ${
                    arqueoEnVivo.diffEfec === 0
                      ? 'bg-emerald-50 text-emerald-800'
                      : arqueoEnVivo.diffEfec > 0
                        ? 'bg-blue-50 text-blue-800'
                        : 'bg-red-50 text-red-800'
                  }`}
                >
                  {arqueoEnVivo.diffEfec === 0
                    ? '✓ Cuadre Exacto en Efectivo'
                    : arqueoEnVivo.diffEfec > 0
                      ? `Sobrante: +${formatCOP(arqueoEnVivo.diffEfec)}`
                      : `Faltante: ${formatCOP(arqueoEnVivo.diffEfec)}`}
                </div>
              </div>

              {/* Arqueo Transferencias */}
              <div className="rounded-xl border border-slate-200 p-4 space-y-3">
                <div className="text-sm font-bold text-slate-900">2. Arqueo Transferencias</div>
                <div className="flex justify-between text-xs text-slate-600">
                  <span>Saldo Esperado Sistema:</span>
                  <strong className="tabular-nums">
                    {formatCOP(sesion.saldoEsperadoTransferencia)}
                  </strong>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Saldo Real en Bancos / Billeteras *
                  </label>
                  <input
                    type="number"
                    required
                    min="0"
                    step="0.01"
                    value={realTransferencia}
                    onChange={(e) => setRealTransferencia(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-bold tabular-nums"
                  />
                </div>
                <div
                  className={`rounded px-2.5 py-1.5 text-xs font-semibold ${
                    arqueoEnVivo.diffTransf === 0
                      ? 'bg-emerald-50 text-emerald-800'
                      : arqueoEnVivo.diffTransf > 0
                        ? 'bg-blue-50 text-blue-800'
                        : 'bg-red-50 text-red-800'
                  }`}
                >
                  {arqueoEnVivo.diffTransf === 0
                    ? '✓ Cuadre Exacto en Transferencias'
                    : arqueoEnVivo.diffTransf > 0
                      ? `Sobrante: +${formatCOP(arqueoEnVivo.diffTransf)}`
                      : `Faltante: ${formatCOP(arqueoEnVivo.diffTransf)}`}
                </div>
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Observaciones del Cierre {arqueoEnVivo.hayDescuadre ? '* (Obligatoria por descuadre)' : '(opcional)'}
              </label>
              <input
                type="text"
                required={arqueoEnVivo.hayDescuadre}
                minLength={arqueoEnVivo.hayDescuadre ? 5 : undefined}
                value={obsCierre}
                onChange={(e) => setObsCierre(e.target.value)}
                placeholder={
                  arqueoEnVivo.hayDescuadre
                    ? 'Explique obligatoriamente el motivo de la diferencia encontrada...'
                    : 'Novedades generales del cierre de jornada...'
                }
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setModalCerrar(false)}
                className="rounded-lg border border-slate-300 px-4 py-2 text-sm text-slate-700"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={cerrandoCaja}
                className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-5 py-2 text-sm font-bold text-white hover:bg-slate-800 disabled:opacity-50"
              >
                <Lock className="h-4 w-4 text-amber-400" />
                {cerrandoCaja ? 'Cerrando Jornada...' : 'Emitir Acta CC y Cerrar Caja'}
              </button>
            </div>
          </form>
        )}
      </Modal>

      {/* MODAL ANULAR MOVIMIENTO MANUAL */}
      <Modal
        abierto={Boolean(movAnular)}
        titulo={`Anular ${movAnular?.categoria || 'Movimiento'}`}
        onCerrar={() => setMovAnular(null)}
      >
        <form onSubmit={handleConfirmarAnularMov} className="space-y-4">
          <div>
            <label className="mb-1 block text-sm font-medium text-slate-700">
              Motivo Justificativo Obligatorio *
            </label>
            <input
              type="text"
              required
              minLength={5}
              autoFocus
              value={motivoAnularMov}
              onChange={(e) => setMotivoAnularMov(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setMovAnular(null)}
              className="rounded-lg border border-slate-300 px-4 py-2 text-sm text-slate-700"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={anulandoMov}
              className="rounded-lg bg-red-600 px-4 py-2 text-sm font-semibold text-white hover:bg-red-700"
            >
              {anulandoMov ? 'Anulando...' : 'Confirmar Anulación'}
            </button>
          </div>
        </form>
      </Modal>

      {/* MODAL DETALLE ACTA DE SESIÓN */}
      <Modal
        abierto={Boolean(detalleSesionModal)}
        titulo={`Resumen de Sesión ${detalleSesionModal?.sesion.consecutivoCierre || detalleSesionModal?.sesion.fechaOperativa || ''}`}
        maxWidthClass="max-w-3xl"
        onCerrar={() => setDetalleSesionModal(null)}
      >
        {detalleSesionModal && (
          <div className="space-y-4 text-xs">
            <div className="grid grid-cols-2 gap-3 rounded-lg bg-slate-50 p-3 sm:grid-cols-4">
              <div>
                <span className="text-slate-500">Jornada:</span>
                <div className="font-bold text-slate-900">
                  {detalleSesionModal.sesion.fechaOperativa}
                </div>
              </div>
              <div>
                <span className="text-slate-500">Estado:</span>
                <div className="font-bold">{detalleSesionModal.sesion.estado}</div>
              </div>
              <div>
                <span className="text-slate-500">Abierta por:</span>
                <div>@{detalleSesionModal.sesion.abiertaPor?.username || '—'}</div>
              </div>
              <div>
                <span className="text-slate-500">Cerrada por:</span>
                <div>@{detalleSesionModal.sesion.cerradaPor?.username || '—'}</div>
              </div>
            </div>

            {detalleSesionModal.sesion.observacionesCierre && (
              <div className="rounded border border-slate-200 bg-amber-50/50 p-2.5 text-slate-700">
                <strong>Observación de cierre:</strong>{' '}
                {detalleSesionModal.sesion.observacionesCierre}
              </div>
            )}

            <div className="max-h-72 overflow-y-auto border border-slate-200 rounded">
              <table className="w-full text-left">
                <thead className="bg-slate-100 uppercase text-slate-600">
                  <tr>
                    <th className="px-3 py-2">Categoría</th>
                    <th className="px-3 py-2">Medio</th>
                    <th className="px-3 py-2 text-right">Monto</th>
                    <th className="px-3 py-2">Estado</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {detalleSesionModal.movimientos.map((m) => (
                    <tr key={m.id} className={m.estado === 'ANULADA' ? 'opacity-45' : ''}>
                      <td className="px-3 py-2 font-medium">{m.categoria}</td>
                      <td className="px-3 py-2">{m.medioPago}</td>
                      <td
                        className={`px-3 py-2 text-right font-bold tabular-nums ${
                          m.tipo === 'INGRESO' ? 'text-emerald-700' : 'text-red-700'
                        }`}
                      >
                        {m.tipo === 'INGRESO' ? '+' : '-'}
                        {formatCOP(m.monto)}
                      </td>
                      <td className="px-3 py-2">{m.estado}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  Ban,
  CheckCircle2,
  History,
  Layers,
  Plus,
  Scale,
  Trash2,
} from 'lucide-react';
import { apiRequest } from '../api/client';
import { Modal } from '../components/Modal';
import {
  ClasificacionInventario,
  Merma,
  MotivoMerma,
  MovimientoInventario,
  Producto,
  TipoMovimientoInventario,
} from '../types/api';
import { formatBultos, formatCOP, formatFechaHora } from '../utils/format';

type TabInventario = 'kardex' | 'clasificacion' | 'mermas';

interface LineaDestinoForm {
  productoDestinoId: string;
  esPrincipal: boolean;
  cantidadBultos: string;
  costoUnitarioAsignado: string;
}

export function InventarioPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const tabUrl = (searchParams.get('tab') as TabInventario) || 'kardex';
  const [tab, setTab] = useState<TabInventario>(tabUrl);

  const [productos, setProductos] = useState<Producto[]>([]);
  const [kardex, setKardex] = useState<MovimientoInventario[]>([]);
  const [clasificaciones, setClasificaciones] = useState<ClasificacionInventario[]>([]);
  const [mermas, setMermas] = useState<Merma[]>([]);

  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [mensaje, setMensaje] = useState<string | null>(null);

  // Filtros Kardex
  const [kardexProductoId, setKardexProductoId] = useState('');
  const [kardexTipo, setKardexTipo] = useState<TipoMovimientoInventario | ''>('');

  // Estado Clasificación
  const [origenId, setOrigenId] = useState('');
  const [cantidadOrigen, setCantidadOrigen] = useState('20');
  const [cantidadPerdida, setCantidadPerdida] = useState('0.5');
  const [lineasDestino, setLineasDestino] = useState<LineaDestinoForm[]>([]);
  const [obsClasificacion, setObsClasificacion] = useState('');
  const [guardandoClasif, setGuardandoClasif] = useState(false);

  // Estado Mermas y Ajustes
  const [modoAjuste, setModoAjuste] = useState<'MERMA' | 'POSITIVO'>('MERMA');
  const [mermaProductoId, setMermaProductoId] = useState('');
  const [mermaCantidad, setMermaCantidad] = useState('1');
  const [mermaMotivo, setMermaMotivo] = useState<MotivoMerma>('DESCOMPOSICION');
  const [mermaCostoPositivo, setMermaCostoPositivo] = useState('0');
  const [mermaObservaciones, setMermaObservaciones] = useState('');
  const [guardandoMerma, setGuardandoMerma] = useState(false);

  // Modal Anulación Clasificación / Merma
  const [anularInv, setAnularInv] = useState<{
    tipo: 'CLASIFICACION' | 'MERMA';
    id: string;
    etiqueta: string;
  } | null>(null);
  const [motivoAnularInv, setMotivoAnularInv] = useState('');
  const [procesandoAnularInv, setProcesandoAnularInv] = useState(false);

  const cambiarTab = (nueva: TabInventario) => {
    setTab(nueva);
    setSearchParams({ tab: nueva });
    setError(null);
    setMensaje(null);
  };

  const cargarTodo = useCallback(async () => {
    setCargando(true);
    setError(null);
    try {
      const kParams = new URLSearchParams();
      if (kardexProductoId) kParams.set('productoId', kardexProductoId);
      if (kardexTipo) kParams.set('tipo', kardexTipo);

      const [resProds, resKardex, resClasif, resMermas] = await Promise.all([
        apiRequest<{ items: Producto[] }>('/api/productos?activo=true'),
        apiRequest<{ items: MovimientoInventario[] }>(`/api/inventario/kardex?${kParams.toString()}`),
        apiRequest<{ items: ClasificacionInventario[] }>('/api/inventario/clasificaciones'),
        apiRequest<{ items: Merma[] }>('/api/inventario/mermas'),
      ]);

      setProductos(resProds.items);
      setKardex(resKardex.items);
      setClasificaciones(resClasif.items);
      setMermas(resMermas.items);

      if (!origenId && resProds.items.length > 0) {
        const sucia = resProds.items.find((p) => p.tipo === 'SUCIA') || resProds.items[0];
        setOrigenId(sucia.id);
      }
      if (!mermaProductoId && resProds.items.length > 0) {
        setMermaProductoId(resProds.items[0].id);
      }
      if (lineasDestino.length === 0 && resProds.items.length > 0) {
        const primera = resProds.items.find((p) => p.tipo === 'CLASIFICADA');
        const sub = resProds.items.find((p) => p.tipo === 'SUBPRODUCTO');
        const iniciales: LineaDestinoForm[] = [];
        if (primera) {
          iniciales.push({
            productoDestinoId: primera.id,
            esPrincipal: true,
            cantidadBultos: '15',
            costoUnitarioAsignado: '0',
          });
        }
        if (sub) {
          iniciales.push({
            productoDestinoId: sub.id,
            esPrincipal: false,
            cantidadBultos: '4.5',
            costoUnitarioAsignado: String(sub.costoReferencia ?? 0),
          });
        }
        setLineasDestino(iniciales);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error cargando inventario');
    } finally {
      setCargando(false);
    }
  }, [kardexProductoId, kardexTipo, origenId, mermaProductoId, lineasDestino.length]);

  useEffect(() => {
    void cargarTodo();
  }, [cargarTodo]);

  // Cálculos en vivo de Clasificación (Balance de Masa + Absorción de Merma)
  const calculoClasificacion = useMemo(() => {
    const prodOrigen = productos.find((p) => p.id === origenId) || null;
    const bultosOrigen = Math.max(0, Number(cantidadOrigen || 0));
    const bultosPerdida = Math.max(0, Number(cantidadPerdida || 0));
    const costoUnitOrigen = prodOrigen?.costoPromedio ?? 0;
    const valorTotalOrigen = Math.round(bultosOrigen * costoUnitOrigen * 100) / 100;

    let sumaDestinos = 0;
    let valorSubproductos = 0;
    let bultosPrincipal = 0;

    for (const l of lineasDestino) {
      const cant = Math.max(0, Number(l.cantidadBultos || 0));
      sumaDestinos += cant;
      if (l.esPrincipal) {
        bultosPrincipal += cant;
      } else {
        const cSub = Math.max(0, Number(l.costoUnitarioAsignado || 0));
        valorSubproductos += Math.round(cant * cSub * 100) / 100;
      }
    }

    const totalSalidasMasa = Math.round((sumaDestinos + bultosPerdida) * 100) / 100;
    const diferenciaMasa = Math.round((bultosOrigen - totalSalidasMasa) * 100) / 100;
    const remanenteValor = Math.round((valorTotalOrigen - valorSubproductos) * 100) / 100;
    const costoUnitarioPrincipal =
      bultosPrincipal > 0 ? Math.round((remanenteValor / bultosPrincipal) * 100) / 100 : 0;

    return {
      prodOrigen,
      bultosOrigen,
      valorTotalOrigen,
      sumaDestinos,
      bultosPerdida,
      diferenciaMasa,
      valorSubproductos,
      remanenteValor,
      bultosPrincipal,
      costoUnitarioPrincipal,
      cuadraMasa: Math.abs(diferenciaMasa) < 0.001 && bultosOrigen > 0,
      valorValido: remanenteValor >= 0,
    };
  }, [productos, origenId, cantidadOrigen, cantidadPerdida, lineasDestino]);

  const handleSeleccionarProductoDestino = (idx: number, prodId: string) => {
    const prod = productos.find((p) => p.id === prodId);
    const copia = [...lineasDestino];
    copia[idx].productoDestinoId = prodId;
    if (!copia[idx].esPrincipal && prod?.costoReferencia !== null && prod?.costoReferencia !== undefined) {
      copia[idx].costoUnitarioAsignado = String(prod.costoReferencia);
    }
    setLineasDestino(copia);
  };

  const marcarComoPrincipal = (idx: number, checked: boolean) => {
    const copia = lineasDestino.map((l, i) => ({
      ...l,
      esPrincipal: i === idx ? checked : false,
    }));
    setLineasDestino(copia);
  };

  const handleGuardarClasificacion = async (e: React.FormEvent) => {
    e.preventDefault();
    setGuardandoClasif(true);
    setError(null);
    setMensaje(null);
    try {
      const res = await apiRequest<{ clasificacion: ClasificacionInventario }>(
        '/api/inventario/clasificaciones',
        {
          method: 'POST',
          body: JSON.stringify({
            productoOrigenId: origenId,
            cantidadOrigenBultos: Number(cantidadOrigen),
            cantidadPerdidaBultos: Number(cantidadPerdida || 0),
            detalles: lineasDestino.map((l) => ({
              productoDestinoId: l.productoDestinoId,
              esPrincipal: l.esPrincipal,
              cantidadBultos: Number(l.cantidadBultos),
              costoUnitarioAsignado: l.esPrincipal ? null : Number(l.costoUnitarioAsignado || 0),
            })),
            observaciones: obsClasificacion.trim() || null,
          }),
        },
      );

      setMensaje(
        `Clasificación ${res.clasificacion.consecutivo} registrada correctamente conservando el valor contable del inventario.`,
      );
      setObsClasificacion('');
      await cargarTodo();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error registrando la clasificación');
    } finally {
      setGuardandoClasif(false);
    }
  };

  const handleGuardarMermaOAjuste = async (e: React.FormEvent) => {
    e.preventDefault();
    setGuardandoMerma(true);
    setError(null);
    setMensaje(null);
    try {
      if (modoAjuste === 'MERMA') {
        const res = await apiRequest<{ merma: Merma }>('/api/inventario/mermas', {
          method: 'POST',
          body: JSON.stringify({
            productoId: mermaProductoId,
            cantidadBultos: Number(mermaCantidad),
            motivo: mermaMotivo,
            observaciones: mermaObservaciones.trim() || null,
          }),
        });
        setMensaje(
          `Merma registrada (${formatBultos(res.merma.cantidadBultos)} bultos valorizados en ${formatCOP(res.merma.costoTotalMerma)}).`,
        );
      } else {
        await apiRequest('/api/inventario/ajustes-positivos', {
          method: 'POST',
          body: JSON.stringify({
            productoId: mermaProductoId,
            cantidadBultos: Number(mermaCantidad),
            costoUnitario: Number(mermaCostoPositivo || 0),
            motivo: mermaObservaciones.trim(),
          }),
        });
        setMensaje('Ajuste positivo autorizado ingresado correctamente al Kardex.');
      }
      setMermaObservaciones('');
      await cargarTodo();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No fue posible registrar el movimiento');
    } finally {
      setGuardandoMerma(false);
    }
  };

  const handleConfirmarAnularInv = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!anularInv) return;
    setProcesandoAnularInv(true);
    setError(null);
    try {
      const url =
        anularInv.tipo === 'CLASIFICACION'
          ? `/api/inventario/clasificaciones/${anularInv.id}/anular`
          : `/api/inventario/mermas/${anularInv.id}/anular`;

      await apiRequest(url, {
        method: 'POST',
        body: JSON.stringify({ motivo: motivoAnularInv.trim() }),
      });

      setMensaje(`${anularInv.etiqueta} anulada y existencias revertidas en Kardex.`);
      setAnularInv(null);
      setMotivoAnularInv('');
      await cargarTodo();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo anular el registro');
    } finally {
      setProcesandoAnularInv(false);
    }
  };

  const prodMermaSel = productos.find((p) => p.id === mermaProductoId) || null;

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-bold text-slate-900">
          Inventario, Kardex, Clasificación y Mermas
        </h2>
        <p className="text-sm text-slate-600">
          Valoración por Promedio Ponderado Móvil, transformación con balance exacto de bultos y
          bloqueo contra stock negativo.
        </p>
      </div>

      {/* Pestañas */}
      <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-3">
        <button
          type="button"
          onClick={() => cambiarTab('kardex')}
          className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-medium ${
            tab === 'kardex'
              ? 'bg-slate-900 text-white'
              : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-50'
          }`}
        >
          <History className="h-4 w-4" />
          Kardex Valorizado
        </button>

        <button
          type="button"
          onClick={() => cambiarTab('clasificacion')}
          className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-medium ${
            tab === 'clasificacion'
              ? 'bg-slate-900 text-white'
              : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-50'
          }`}
        >
          <Layers className="h-4 w-4" />
          Clasificación de Papa (CL)
        </button>

        <button
          type="button"
          onClick={() => cambiarTab('mermas')}
          className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-medium ${
            tab === 'mermas'
              ? 'bg-slate-900 text-white'
              : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-50'
          }`}
        >
          <Scale className="h-4 w-4" />
          Mermas y Ajustes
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

      {/* TAB 1: KARDEX */}
      {tab === 'kardex' && (
        <div className="space-y-4">
          <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:flex-row">
            <select
              value={kardexProductoId}
              onChange={(e) => setKardexProductoId(e.target.value)}
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            >
              <option value="">Todos los productos</option>
              {productos.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.nombre} (Stock: {formatBultos(p.stockBultos)})
                </option>
              ))}
            </select>

            <select
              value={kardexTipo}
              onChange={(e) => setKardexTipo(e.target.value as TipoMovimientoInventario | '')}
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            >
              <option value="">Todos los tipos de movimiento</option>
              <option value="COMPRA">Compra</option>
              <option value="CLASIFICACION_SALIDA">Salida por Clasificación</option>
              <option value="CLASIFICACION_ENTRADA">Entrada por Clasificación</option>
              <option value="MERMA">Merma</option>
              <option value="AJUSTE_POSITIVO">Ajuste Positivo</option>
              <option value="AJUSTE_NEGATIVO">Ajuste Negativo</option>
            </select>
          </div>

          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                  <tr>
                    <th className="px-4 py-3">Fecha y Hora</th>
                    <th className="px-4 py-3">Producto</th>
                    <th className="px-4 py-3">Operación</th>
                    <th className="px-4 py-3 text-right">Bultos Mov.</th>
                    <th className="px-4 py-3 text-right">Saldo Bultos</th>
                    <th className="px-4 py-3 text-right">Costo Unit. Mov.</th>
                    <th className="px-4 py-3 text-right">Costo Prom. Result.</th>
                    <th className="px-4 py-3">Detalle</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {kardex.map((m) => {
                    const esEntrada = m.stockResultante >= m.stockAnterior;
                    return (
                      <tr key={m.id} className="hover:bg-slate-50">
                        <td className="px-4 py-3 whitespace-nowrap text-xs tabular-nums text-slate-600">
                          {formatFechaHora(m.fecha)}
                        </td>
                        <td className="px-4 py-3 font-medium text-slate-900">
                          {m.producto?.nombre || '—'}
                        </td>
                        <td className="px-4 py-3">
                          <span
                            className={`rounded-md px-2 py-0.5 text-xs font-medium ${
                              esEntrada
                                ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                                : 'bg-amber-50 text-amber-800 border border-amber-200'
                            }`}
                          >
                            {m.tipo}
                          </span>
                        </td>
                        <td
                          className={`px-4 py-3 text-right font-bold tabular-nums ${
                            esEntrada ? 'text-emerald-700' : 'text-red-700'
                          }`}
                        >
                          {esEntrada ? '+' : '-'}
                          {formatBultos(m.cantidadBultos)}
                        </td>
                        <td className="px-4 py-3 text-right tabular-nums text-xs">
                          <span className="text-slate-400">{formatBultos(m.stockAnterior)} → </span>
                          <strong className="text-slate-900">
                            {formatBultos(m.stockResultante)}
                          </strong>
                        </td>
                        <td className="px-4 py-3 text-right tabular-nums text-xs">
                          {formatCOP(m.costoUnitarioMovimiento)}
                        </td>
                        <td className="px-4 py-3 text-right font-semibold tabular-nums">
                          {formatCOP(m.costoPromedioResultante)}
                        </td>
                        <td className="px-4 py-3 text-xs text-slate-600">
                          {m.observaciones || '—'}
                        </td>
                      </tr>
                    );
                  })}
                  {kardex.length === 0 && (
                    <tr>
                      <td colSpan={8} className="px-5 py-8 text-center text-slate-500">
                        {cargando
                          ? 'Cargando Kardex...'
                          : 'Aún no existen movimientos en inventario.'}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: CLASIFICACIÓN */}
      {tab === 'clasificacion' && (
        <div className="space-y-6">
          <form
            onSubmit={handleGuardarClasificacion}
            className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm space-y-5"
          >
            <div>
              <h3 className="text-base font-bold text-slate-900">
                Registrar Proceso de Selección / Clasificación
              </h3>
              <p className="text-xs text-slate-600">
                La suma de productos destino más la pérdida física debe igualar exactamente los
                bultos salientes del origen. El producto principal absorbe el remanente de costo y
                la merma.
              </p>
            </div>

            <div className="grid grid-cols-1 gap-4 rounded-xl bg-slate-50 p-4 sm:grid-cols-3 border border-slate-200">
              <div>
                <label className="mb-1 block text-xs font-semibold uppercase text-slate-600">
                  Producto Origen *
                </label>
                <select
                  required
                  value={origenId}
                  onChange={(e) => setOrigenId(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                >
                  {productos.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.nombre} — Disp: {formatBultos(p.stockBultos)} bultos (
                      {formatCOP(p.costoPromedio)})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold uppercase text-slate-600">
                  Cantidad Origen (Bultos) *
                </label>
                <input
                  type="number"
                  required
                  min="0.01"
                  step="0.01"
                  value={cantidadOrigen}
                  onChange={(e) => setCantidadOrigen(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm tabular-nums"
                />
                <span className="mt-1 block text-[11px] text-slate-500">
                  Valor total saliente: <strong>{formatCOP(calculoClasificacion.valorTotalOrigen)}</strong>
                </span>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold uppercase text-slate-600">
                  Pérdida / Tierra / Pudrición (Bultos)
                </label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={cantidadPerdida}
                  onChange={(e) => setCantidadPerdida(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm tabular-nums"
                />
              </div>
            </div>

            {/* Líneas Destino */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <h4 className="text-sm font-semibold text-slate-900">
                  Productos Resultantes (Principal + Subproductos)
                </h4>
                <button
                  type="button"
                  onClick={() =>
                    setLineasDestino([
                      ...lineasDestino,
                      {
                        productoDestinoId: productos[0]?.id || '',
                        esPrincipal: false,
                        cantidadBultos: '1',
                        costoUnitarioAsignado: '0',
                      },
                    ])
                  }
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Añadir Producto Destino
                </button>
              </div>

              {lineasDestino.map((linea, idx) => (
                <div
                  key={idx}
                  className={`grid grid-cols-1 gap-3 rounded-lg border p-3 sm:grid-cols-12 sm:items-center ${
                    linea.esPrincipal
                      ? 'border-emerald-300 bg-emerald-50/40'
                      : 'border-slate-200 bg-white'
                  }`}
                >
                  <div className="sm:col-span-4">
                    <label className="mb-1 block text-[11px] font-medium text-slate-600">
                      Producto Destino *
                    </label>
                    <select
                      required
                      value={linea.productoDestinoId}
                      onChange={(e) => handleSeleccionarProductoDestino(idx, e.target.value)}
                      className="w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                    >
                      <option value="">Seleccione...</option>
                      {productos.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.nombre} ({p.tipo})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="sm:col-span-2">
                    <label className="flex items-center gap-2 text-xs font-semibold text-slate-800 pt-4 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={linea.esPrincipal}
                        onChange={(e) => marcarComoPrincipal(idx, e.target.checked)}
                        className="rounded border-slate-300 text-emerald-600"
                      />
                      Es Principal
                    </label>
                  </div>

                  <div className="sm:col-span-2">
                    <label className="mb-1 block text-[11px] font-medium text-slate-600">
                      Bultos Obtenidos *
                    </label>
                    <input
                      type="number"
                      required
                      min="0.01"
                      step="0.01"
                      value={linea.cantidadBultos}
                      onChange={(e) => {
                        const copia = [...lineasDestino];
                        copia[idx].cantidadBultos = e.target.value;
                        setLineasDestino(copia);
                      }}
                      className="w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs tabular-nums"
                    />
                  </div>

                  <div className="sm:col-span-3">
                    <label className="mb-1 block text-[11px] font-medium text-slate-600">
                      {linea.esPrincipal
                        ? 'Costo Unit. Absorbido (Auto)'
                        : 'Costo Unit. Subproducto'}
                    </label>
                    {linea.esPrincipal ? (
                      <div className="rounded border border-emerald-300 bg-emerald-100/70 px-2.5 py-1.5 text-xs font-bold tabular-nums text-emerald-900">
                        {formatCOP(calculoClasificacion.costoUnitarioPrincipal)} / bulto
                      </div>
                    ) : (
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        value={linea.costoUnitarioAsignado}
                        onChange={(e) => {
                          const copia = [...lineasDestino];
                          copia[idx].costoUnitarioAsignado = e.target.value;
                          setLineasDestino(copia);
                        }}
                        className="w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs tabular-nums"
                      />
                    )}
                  </div>

                  <div className="sm:col-span-1 flex justify-end pt-4">
                    {lineasDestino.length > 1 && (
                      <button
                        type="button"
                        onClick={() =>
                          setLineasDestino(lineasDestino.filter((_, i) => i !== idx))
                        }
                        className="rounded p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>

            {/* Semáforo Balance de Masa y Valoración */}
            <div
              className={`flex flex-col justify-between gap-3 rounded-xl border p-4 sm:flex-row sm:items-center ${
                calculoClasificacion.cuadraMasa && calculoClasificacion.valorValido
                  ? 'border-emerald-300 bg-emerald-50 text-emerald-900'
                  : 'border-amber-300 bg-amber-50 text-amber-900'
              }`}
            >
              <div className="flex items-center gap-2.5 text-sm">
                {calculoClasificacion.cuadraMasa && calculoClasificacion.valorValido ? (
                  <CheckCircle2 className="h-5 w-5 text-emerald-600 shrink-0" />
                ) : (
                  <AlertTriangle className="h-5 w-5 text-amber-600 shrink-0" />
                )}
                <div>
                  <div className="font-semibold">
                    {calculoClasificacion.cuadraMasa
                      ? `Balance físico exacto (${formatBultos(calculoClasificacion.bultosOrigen)} bultos)`
                      : calculoClasificacion.diferenciaMasa > 0
                        ? `Faltan asignar ${formatBultos(calculoClasificacion.diferenciaMasa)} bultos entre destinos o pérdida`
                        : `Sobran ${formatBultos(Math.abs(calculoClasificacion.diferenciaMasa))} bultos respecto al origen`}
                  </div>
                  <div className="text-xs opacity-90">
                    Subproductos: {formatCOP(calculoClasificacion.valorSubproductos)} • Remanente
                    absorbido:{' '}
                    <strong>{formatCOP(calculoClasificacion.remanenteValor)}</strong>
                  </div>
                </div>
              </div>

              <button
                type="submit"
                disabled={
                  guardandoClasif ||
                  !calculoClasificacion.cuadraMasa ||
                  !calculoClasificacion.valorValido
                }
                className="rounded-lg bg-slate-900 px-5 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
              >
                {guardandoClasif ? 'Procesando...' : 'Ejecutar Clasificación'}
              </button>
            </div>
          </form>

          {/* Historial Clasificaciones */}
          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
            <div className="border-b border-slate-200 px-6 py-4">
              <h3 className="text-sm font-semibold text-slate-900">
                Historial de Clasificaciones ({clasificaciones.length})
              </h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                  <tr>
                    <th className="px-4 py-3">Consecutivo</th>
                    <th className="px-4 py-3">Fecha</th>
                    <th className="px-4 py-3">Origen</th>
                    <th className="px-4 py-3 text-right">Bultos Origen</th>
                    <th className="px-4 py-3 text-right">Pérdida</th>
                    <th className="px-4 py-3">Resultado Destinos</th>
                    <th className="px-4 py-3 text-center">Acción</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {clasificaciones.map((c) => (
                    <tr
                      key={c.id}
                      className={`hover:bg-slate-50 ${c.estado === 'ANULADA' ? 'opacity-50' : ''}`}
                    >
                      <td className="px-4 py-3 font-mono text-xs font-bold text-slate-900">
                        {c.consecutivo}
                      </td>
                      <td className="px-4 py-3 text-xs tabular-nums text-slate-600">
                        {formatFechaHora(c.fecha)}
                      </td>
                      <td className="px-4 py-3 font-medium text-slate-900">
                        {c.productoOrigen?.nombre}
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums">
                        {formatBultos(c.cantidadOrigenBultos)}
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums text-amber-700">
                        {formatBultos(c.cantidadPerdidaBultos)}
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-700">
                        {c.detalles
                          .map(
                            (d) =>
                              `${d.productoDestino?.nombre}: ${formatBultos(d.cantidadBultos)} (${formatCOP(d.costoUnitarioResultante)})`,
                          )
                          .join(' • ')}
                      </td>
                      <td className="px-4 py-3 text-center">
                        {c.estado === 'ACTIVA' ? (
                          <button
                            type="button"
                            onClick={() => {
                              setAnularInv({
                                tipo: 'CLASIFICACION',
                                id: c.id,
                                etiqueta: `Clasificación ${c.consecutivo}`,
                              });
                              setMotivoAnularInv('');
                            }}
                            className="inline-flex items-center gap-1 rounded border border-red-200 px-2 py-0.5 text-xs text-red-600 hover:bg-red-50"
                          >
                            <Ban className="h-3 w-3" />
                            Anular
                          </button>
                        ) : (
                          <span className="text-xs font-semibold text-red-600">ANULADA</span>
                        )}
                      </td>
                    </tr>
                  ))}
                  {clasificaciones.length === 0 && (
                    <tr>
                      <td colSpan={7} className="px-5 py-6 text-center text-slate-500">
                        No se han registrado clasificaciones aún.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: MERMAS Y AJUSTES */}
      {tab === 'mermas' && (
        <div className="space-y-6">
          <form
            onSubmit={handleGuardarMermaOAjuste}
            className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm space-y-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h3 className="text-base font-bold text-slate-900">
                Registrar Merma o Ajuste Autorizado de Stock
              </h3>
              <div className="inline-flex rounded-lg border border-slate-200 p-1 bg-slate-50 text-xs">
                <button
                  type="button"
                  onClick={() => setModoAjuste('MERMA')}
                  className={`rounded-md px-3 py-1.5 font-semibold ${
                    modoAjuste === 'MERMA' ? 'bg-slate-900 text-white' : 'text-slate-600'
                  }`}
                >
                  Salida por Merma / Ajuste (-)
                </button>
                <button
                  type="button"
                  onClick={() => setModoAjuste('POSITIVO')}
                  className={`rounded-md px-3 py-1.5 font-semibold ${
                    modoAjuste === 'POSITIVO' ? 'bg-emerald-700 text-white' : 'text-slate-600'
                  }`}
                >
                  Ajuste Positivo Autorizado (+)
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div>
                <label className="mb-1 block text-xs font-semibold uppercase text-slate-600">
                  Producto *
                </label>
                <select
                  required
                  value={mermaProductoId}
                  onChange={(e) => setMermaProductoId(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                >
                  {productos.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.nombre} (Stock: {formatBultos(p.stockBultos)})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold uppercase text-slate-600">
                  Cantidad (Bultos) *
                </label>
                <input
                  type="number"
                  required
                  min="0.01"
                  step="0.01"
                  value={mermaCantidad}
                  onChange={(e) => setMermaCantidad(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm tabular-nums"
                />
                {modoAjuste === 'MERMA' && prodMermaSel && (
                  <span className="mt-1 block text-[11px] text-slate-500">
                    Costo estimado merma:{' '}
                    <strong>
                      {formatCOP(Number(mermaCantidad || 0) * prodMermaSel.costoPromedio)}
                    </strong>
                  </span>
                )}
              </div>

              {modoAjuste === 'MERMA' ? (
                <div>
                  <label className="mb-1 block text-xs font-semibold uppercase text-slate-600">
                    Motivo de Merma *
                  </label>
                  <select
                    value={mermaMotivo}
                    onChange={(e) => setMermaMotivo(e.target.value as MotivoMerma)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  >
                    <option value="DESCOMPOSICION">Descomposición / Pudrición</option>
                    <option value="DANO_FISICO">Daño Físico</option>
                    <option value="ERROR_OPERATIVO">Error Operativo</option>
                    <option value="AJUSTE_AUTORIZADO">Ajuste Negativo Autorizado</option>
                    <option value="OTROS">Otros (requiere observación)</option>
                  </select>
                </div>
              ) : (
                <div>
                  <label className="mb-1 block text-xs font-semibold uppercase text-slate-600">
                    Costo Unitario Entrada (COP) *
                  </label>
                  <input
                    type="number"
                    required
                    min="0"
                    step="0.01"
                    value={mermaCostoPositivo}
                    onChange={(e) => setMermaCostoPositivo(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm tabular-nums"
                  />
                </div>
              )}
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold uppercase text-slate-600">
                Justificación / Observación {modoAjuste === 'POSITIVO' || mermaMotivo === 'OTROS' ? '*' : ''}
              </label>
              <input
                type="text"
                required={modoAjuste === 'POSITIVO' || mermaMotivo === 'OTROS'}
                value={mermaObservaciones}
                onChange={(e) => setMermaObservaciones(e.target.value)}
                placeholder="Detalle obligatorio para auditoría..."
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={guardandoMerma}
                className="rounded-lg bg-slate-900 px-5 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-60"
              >
                {guardandoMerma ? 'Guardando...' : 'Confirmar Registro'}
              </button>
            </div>
          </form>

          {/* Historial Mermas */}
          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
            <div className="border-b border-slate-200 px-6 py-4">
              <h3 className="text-sm font-semibold text-slate-900">
                Historial de Mermas y Bajas ({mermas.length})
              </h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                  <tr>
                    <th className="px-4 py-3">Fecha</th>
                    <th className="px-4 py-3">Producto</th>
                    <th className="px-4 py-3">Motivo</th>
                    <th className="px-4 py-3 text-right">Bultos</th>
                    <th className="px-4 py-3 text-right">Costo Unit. Hist.</th>
                    <th className="px-4 py-3 text-right">Costo Total Merma</th>
                    <th className="px-4 py-3">Observación</th>
                    <th className="px-4 py-3 text-center">Acción</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {mermas.map((m) => (
                    <tr
                      key={m.id}
                      className={`hover:bg-slate-50 ${m.estado === 'ANULADA' ? 'opacity-50' : ''}`}
                    >
                      <td className="px-4 py-3 text-xs tabular-nums text-slate-600">
                        {formatFechaHora(m.fecha)}
                      </td>
                      <td className="px-4 py-3 font-medium text-slate-900">{m.producto?.nombre}</td>
                      <td className="px-4 py-3 text-xs">{m.motivo}</td>
                      <td className="px-4 py-3 text-right font-semibold tabular-nums text-red-700">
                        -{formatBultos(m.cantidadBultos)}
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums text-xs">
                        {formatCOP(m.costoUnitarioHistorico)}
                      </td>
                      <td className="px-4 py-3 text-right font-bold tabular-nums text-slate-900">
                        {formatCOP(m.costoTotalMerma)}
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-600">
                        {m.observaciones || '—'}
                      </td>
                      <td className="px-4 py-3 text-center">
                        {m.estado === 'ACTIVA' ? (
                          <button
                            type="button"
                            onClick={() => {
                              setAnularInv({
                                tipo: 'MERMA',
                                id: m.id,
                                etiqueta: `Merma de ${m.producto?.nombre || 'producto'}`,
                              });
                              setMotivoAnularInv('');
                            }}
                            className="inline-flex items-center gap-1 rounded border border-red-200 px-2 py-0.5 text-xs text-red-600 hover:bg-red-50"
                          >
                            <Ban className="h-3 w-3" />
                            Anular
                          </button>
                        ) : (
                          <span className="text-xs font-semibold text-red-600">ANULADA</span>
                        )}
                      </td>
                    </tr>
                  ))}
                  {mermas.length === 0 && (
                    <tr>
                      <td colSpan={8} className="px-5 py-6 text-center text-slate-500">
                        Sin mermas registradas.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* MODAL ANULACIÓN CLASIFICACIÓN / MERMA */}
      <Modal
        abierto={Boolean(anularInv)}
        titulo={`Anular ${anularInv?.etiqueta || ''}`}
        onCerrar={() => setAnularInv(null)}
      >
        <form onSubmit={handleConfirmarAnularInv} className="space-y-4">
          <p className="text-xs text-slate-600">
            Revertirá el movimiento en el Kardex validando que las existencias resultantes sean
            válidas.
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
              value={motivoAnularInv}
              onChange={(e) => setMotivoAnularInv(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setAnularInv(null)}
              className="rounded-lg border border-slate-300 px-4 py-2 text-sm text-slate-700"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={procesandoAnularInv}
              className="rounded-lg bg-red-600 px-4 py-2 text-sm font-semibold text-white hover:bg-red-700"
            >
              {procesandoAnularInv ? 'Anulando...' : 'Confirmar Anulación'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

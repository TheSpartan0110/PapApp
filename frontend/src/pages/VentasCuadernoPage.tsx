import React, { useEffect, useState } from 'react';
import { apiFetch, formatCOP, openPdfInTab } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { comprimirImagenCuaderno } from '../utils/image';

interface Producto {
  id: number;
  codigo: string;
  nombre: string;
  stockBultos: string;
}

interface Cliente {
  id: number;
  codigo: string;
  nombre: string;
  esCliente: boolean;
  esGenericoCaja: boolean;
  nivelRiesgo: string;
  saldoPorCobrar: string;
}

interface VentaRow {
  id: number;
  consecutivo: string;
  fechaOperativa: string;
  total: string;
  saldoPendiente: string;
  modalidad: string;
  estado: string;
  terceroCliente: { nombre: string };
  detalles: Array<{ id: number; cantidadBultos: string; cantidadDevuelta: string; subtotal: string; producto: { nombre: string } }>;
}

interface RenglonPlanilla {
  cantidadBultos: string;
  productoId: number | '';
  terceroClienteId: number | '';
  modoPrecio: 'UNITARIO' | 'TOTAL';
  valor: string;
  modalidad: 'CONTADO' | 'CREDITO';
  medioPago: 'EFECTIVO' | 'TRANSFERENCIA';
  abonoInicial: string;
  vendedorReferencia: string;
  confianza?: 'ALTA' | 'MEDIA' | 'BAJA';
  observacionIa?: string | null;
}

const filaVacia = (): RenglonPlanilla => ({
  cantidadBultos: '',
  productoId: '',
  terceroClienteId: '',
  modoPrecio: 'UNITARIO',
  valor: '',
  modalidad: 'CONTADO',
  medioPago: 'EFECTIVO',
  abonoInicial: '',
  vendedorReferencia: '',
});

export function VentasCuadernoPage() {
  const { fechaOperativa, modoMiles } = useAuth();
  const [tab, setTab] = useState<'planilla' | 'individual' | 'listado'>('planilla');
  const [productos, setProductos] = useState<Producto[]>([]);
  const [clientes, setClientes] = useState<Cliente[]>([]);
  const [ventas, setVentas] = useState<VentaRow[]>([]);

  const [renglones, setRenglones] = useState<RenglonPlanilla[]>([filaVacia(), filaVacia(), filaVacia()]);
  const [agruparMostrador, setAgruparMostrador] = useState(true);
  const [agruparPorCliente, setAgruparPorCliente] = useState(true);
  const [origenIa, setOrigenIa] = useState(false);
  const [iaLoading, setIaLoading] = useState(false);
  const [dragActive, setDragActive] = useState(false);

  // Factura Individual
  const [indClienteId, setIndClienteId] = useState<string>('');
  const [indModalidad, setIndModalidad] = useState<'CONTADO' | 'CREDITO'>('CONTADO');
  const [indMedio, setIndMedio] = useState<'EFECTIVO' | 'TRANSFERENCIA'>('EFECTIVO');
  const [indAbono, setIndAbono] = useState('');
  const [indVendedor, setIndVendedor] = useState('');
  const [indLineas, setIndLineas] = useState<
    Array<{ productoId: string; cantidadBultos: string; modoPrecio: 'UNITARIO' | 'TOTAL'; valor: string; descuento: string }>
  >([{ productoId: '', cantidadBultos: '', modoPrecio: 'UNITARIO', valor: '', descuento: '0' }]);

  // Modal Devolución
  const [devVenta, setDevVenta] = useState<VentaRow | null>(null);
  const [devCants, setDevCants] = useState<Record<number, string>>({});
  const [devMotivo, setDevMotivo] = useState('');

  const [msg, setMsg] = useState('');
  const mult = modoMiles ? 1000 : 1;

  const load = () => {
    apiFetch<{ items: Producto[] }>('/productos?activo=true').then((r) => setProductos(r.items));
    apiFetch<{ items: Cliente[] }>('/terceros?rol=cliente&activo=true').then((r) => setClientes(r.items));
    apiFetch<{ items: VentaRow[] }>('/ventas').then((r) => setVentas(r.items));
  };

  useEffect(() => {
    load();
  }, []);

  const procesarImagenIA = async (file: File) => {
    setIaLoading(true);
    setMsg('Comprimiendo y analizando foto del cuaderno con IA en memoria...');
    try {
      const comprimida = await comprimirImagenCuaderno(file);
      const fd = new FormData();
      fd.append('file', comprimida);
      const res = await apiFetch<{
        lineas: Array<{
          cantidadBultos: number;
          productoId: number | null;
          terceroClienteId: number | null;
          modoPrecio: 'UNITARIO' | 'TOTAL';
          valorMonetario: number;
          modalidad: 'CONTADO' | 'CREDITO';
          medioPago: 'EFECTIVO' | 'TRANSFERENCIA';
          confianza: 'ALTA' | 'MEDIA' | 'BAJA';
          observacionIa: string | null;
        }>;
      }>('/ventas/transcribir-cuaderno', { method: 'POST', body: fd });

      const nuevas: RenglonPlanilla[] = res.lineas.map((l) => ({
        cantidadBultos: String(l.cantidadBultos),
        productoId: l.productoId ?? '',
        terceroClienteId: l.terceroClienteId ?? '',
        modoPrecio: l.modoPrecio,
        valor: String(modoMiles ? l.valorMonetario / 1000 : l.valorMonetario),
        modalidad: l.modalidad,
        medioPago: l.medioPago,
        abonoInicial: '',
        vendedorReferencia: '',
        confianza: l.confianza,
        observacionIa: l.observacionIa,
      }));
      setRenglones(nuevas.length > 0 ? nuevas : [filaVacia()]);
      setOrigenIa(true);
      setMsg(`IA extrajo ${nuevas.length} renglones. Revisa las filas resaltadas en amarillo antes de guardar.`);
    } catch (err) {
      setMsg((err as Error).message);
    } finally {
      setIaLoading(false);
    }
  };

  const handlePaste = (e: React.ClipboardEvent) => {
    if (tab !== 'planilla') return;
    const items = e.clipboardData?.items;
    if (!items) return;
    for (const item of Array.from(items)) {
      if (item.type.startsWith('image/')) {
        const file = item.getAsFile();
        if (file) {
          e.preventDefault();
          procesarImagenIA(file);
        }
        break;
      }
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragActive(false);
    const file = e.dataTransfer.files?.[0];
    if (file && file.type.startsWith('image/')) {
      procesarImagenIA(file);
    }
  };

  const guardarPlanilla = async () => {
    setMsg('');
    try {
      const validas = renglones
        .filter((r) => Number(r.cantidadBultos) > 0 && r.productoId !== '')
        .map((r) => ({
          cantidadBultos: Number(r.cantidadBultos),
          productoId: Number(r.productoId),
          terceroClienteId: r.terceroClienteId === '' ? null : Number(r.terceroClienteId),
          modoPrecio: r.modoPrecio,
          valor: (Number(r.valor) || 0) * mult,
          descuento: 0,
          modalidad: r.modalidad,
          medioPago: r.medioPago,
          abonoInicial: (Number(r.abonoInicial) || 0) * mult,
          vendedorReferencia: r.vendedorReferencia || undefined,
        }));

      if (validas.length === 0) {
        setMsg('Ingresa al menos una venta válida en la planilla.');
        return;
      }

      const res = await apiFetch<{ totalFacturas: number }>('/ventas/lote', {
        method: 'POST',
        body: JSON.stringify({
          fechaOperativa,
          agruparMostrador,
          agruparPorCliente,
          origenCaptura: origenIa ? 'IA_CUADERNO' : 'PLANILLA_CUADERNO',
          renglones: validas,
        }),
      });
      setRenglones([filaVacia(), filaVacia(), filaVacia()]);
      setOrigenIa(false);
      setMsg(`¡Listo! Se generaron ${res.totalFacturas} facturas correctamente.`);
      load();
    } catch (err) {
      setMsg((err as Error).message);
    }
  };

  const guardarIndividual = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg('');
    try {
      const mostrador = clientes.find((c) => c.esGenericoCaja);
      const cliId = indClienteId ? Number(indClienteId) : mostrador?.id ?? 0;
      const detalles = indLineas
        .filter((l) => l.productoId && Number(l.cantidadBultos) > 0)
        .map((l) => ({
          productoId: Number(l.productoId),
          cantidadBultos: Number(l.cantidadBultos),
          modoPrecio: l.modoPrecio,
          valor: (Number(l.valor) || 0) * mult,
          descuento: (Number(l.descuento) || 0) * mult,
        }));
      const res = await apiFetch<{ item: { consecutivo: string } }>('/ventas', {
        method: 'POST',
        body: JSON.stringify({
          fechaOperativa,
          terceroClienteId: cliId,
          modalidad: indModalidad,
          medioPagoInicial: indMedio,
          abonoInicial: (Number(indAbono) || 0) * mult,
          vendedorReferencia: indVendedor || undefined,
          detalles,
        }),
      });
      setIndLineas([{ productoId: '', cantidadBultos: '', modoPrecio: 'UNITARIO', valor: '', descuento: '0' }]);
      setIndAbono('');
      setMsg(`Factura ${res.item.consecutivo} emitida.`);
      load();
    } catch (err) {
      setMsg((err as Error).message);
    }
  };

  const ejecutarDevolucion = async () => {
    if (!devVenta) return;
    setMsg('');
    try {
      const detalles = Object.entries(devCants)
        .filter(([, v]) => Number(v) > 0)
        .map(([detId, v]) => ({ detalleVentaId: Number(detId), cantidadBultos: Number(v) }));
      const res = await apiFetch<{ item: { consecutivo: string } }>('/ventas/devoluciones', {
        method: 'POST',
        body: JSON.stringify({
          fechaOperativa,
          ventaId: devVenta.id,
          motivo: devMotivo,
          detalles,
        }),
      });
      setDevVenta(null);
      setDevCants({});
      setDevMotivo('');
      setMsg(`Devolución ${res.item.consecutivo} registrada.`);
      load();
    } catch (err) {
      setMsg((err as Error).message);
    }
  };

  const anularVenta = async (id: number, consecutivo: string) => {
    const motivo = window.prompt(`Motivo obligatorio para anular ${consecutivo}:`);
    if (!motivo || motivo.trim().length < 3) return;
    try {
      await apiFetch(`/ventas/${id}/anular`, {
        method: 'POST',
        body: JSON.stringify({ motivo, modoCajaCerrada: 'REABRIR_FECHA' }),
      });
      setMsg(`Factura ${consecutivo} anulada.`);
      load();
    } catch (err) {
      setMsg((err as Error).message);
    }
  };

  const totalPlanilla = renglones.reduce((acc, r) => {
    const sub =
      r.modoPrecio === 'TOTAL'
        ? (Number(r.valor) || 0) * mult
        : (Number(r.cantidadBultos) || 0) * ((Number(r.valor) || 0) * mult);
    return acc + sub;
  }, 0);

  return (
    <div className="space-y-6" onPaste={handlePaste}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-xl font-bold text-slate-900">Ventas, Planilla de Cuaderno y Devoluciones</h1>
        <div className="flex gap-2">
          <button onClick={() => setTab('planilla')} className={`px-3 py-1.5 rounded text-xs font-bold ${tab === 'planilla' ? 'bg-amber-500 text-slate-950' : 'bg-slate-200'}`}>
            Planilla Cuaderno (+ IA)
          </button>
          <button onClick={() => setTab('individual')} className={`px-3 py-1.5 rounded text-xs font-bold ${tab === 'individual' ? 'bg-amber-500 text-slate-950' : 'bg-slate-200'}`}>
            Factura Individual (FV)
          </button>
          <button onClick={() => setTab('listado')} className={`px-3 py-1.5 rounded text-xs font-bold ${tab === 'listado' ? 'bg-amber-500 text-slate-950' : 'bg-slate-200'}`}>
            Listado y Devoluciones
          </button>
        </div>
      </div>

      {msg && <div className="p-2.5 bg-amber-50 border border-amber-300 rounded text-sm">{msg}</div>}

      {tab === 'planilla' && (
        <div className="space-y-4">
          {/* Dropzone IA Foto -> Planilla */}
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragActive(true);
            }}
            onDragLeave={() => setDragActive(false)}
            onDrop={handleDrop}
            className={`p-3 rounded-lg border-2 border-dashed flex flex-wrap items-center justify-between gap-3 transition ${
              dragActive ? 'border-indigo-500 bg-indigo-50' : 'border-slate-300 bg-white'
            }`}
          >
            <div className="text-xs text-slate-600">
              <strong className="text-slate-900">Asistente IA de Cuaderno (Opcional BYOK):</strong> Arrastra aquí una foto del cuaderno o presiona <kbd className="px-1.5 py-0.5 bg-slate-200 rounded font-mono">Ctrl+V</kbd> directamente desde WhatsApp Web. La imagen se descarta de memoria al terminar.
            </div>
            <label className="px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold rounded cursor-pointer">
              {iaLoading ? 'Transcribiendo...' : 'Seleccionar Foto'}
              <input
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => e.target.files?.[0] && procesarImagenIA(e.target.files[0])}
              />
            </label>
          </div>

          <div className="bg-white p-4 rounded-lg border border-slate-200 space-y-3">
            <div className="flex flex-wrap gap-4 text-xs font-medium text-slate-700">
              <label className="flex items-center gap-1.5">
                <input type="checkbox" checked={agruparMostrador} onChange={(e) => setAgruparMostrador(e.target.checked)} />
                Agrupar ventas de Mostrador (44444) en 1 factura por medio de pago
              </label>
              <label className="flex items-center gap-1.5">
                <input type="checkbox" checked={agruparPorCliente} onChange={(e) => setAgruparPorCliente(e.target.checked)} />
                Agrupar renglones del mismo cliente nominal
              </label>
              <span className="ml-auto font-bold text-slate-900">Total Planilla: {formatCOP(totalPlanilla)}</span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-slate-100 uppercase text-slate-600">
                  <tr>
                    <th className="p-2 w-16">Bultos</th>
                    <th className="p-2">Producto</th>
                    <th className="p-2">Cliente (vacío = 44444)</th>
                    <th className="p-2 w-24">Modo</th>
                    <th className="p-2 w-24">Valor {modoMiles ? '(Mil)' : ''}</th>
                    <th className="p-2 w-24">Modalidad</th>
                    <th className="p-2 w-24">Medio</th>
                    <th className="p-2 w-20">Abono Ini.</th>
                    <th className="p-2 text-right">Subtotal</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {renglones.map((r, i) => {
                    const dudosa = r.confianza && (r.confianza !== 'ALTA' || !r.productoId);
                    const sub =
                      r.modoPrecio === 'TOTAL'
                        ? (Number(r.valor) || 0) * mult
                        : (Number(r.cantidadBultos) || 0) * ((Number(r.valor) || 0) * mult);
                    return (
                      <tr key={i} className={dudosa ? 'bg-amber-100' : ''}>
                        <td className="p-1">
                          <input
                            type="number"
                            step="0.01"
                            value={r.cantidadBultos}
                            onChange={(e) => {
                              const next = [...renglones];
                              next[i].cantidadBultos = e.target.value;
                              setRenglones(next);
                            }}
                            className="w-full"
                          />
                        </td>
                        <td className="p-1">
                          <select
                            value={r.productoId}
                            onChange={(e) => {
                              const next = [...renglones];
                              next[i].productoId = e.target.value ? Number(e.target.value) : '';
                              setRenglones(next);
                            }}
                            className="w-full"
                          >
                            <option value="">-- Producto --</option>
                            {productos.map((p) => (
                              <option key={p.id} value={p.id}>
                                {p.codigo} - {p.nombre} ({p.stockBultos})
                              </option>
                            ))}
                          </select>
                          {r.observacionIa && <div className="text-[11px] text-amber-900 font-medium">{r.observacionIa}</div>}
                        </td>
                        <td className="p-1">
                          <select
                            value={r.terceroClienteId}
                            onChange={(e) => {
                              const next = [...renglones];
                              const val = e.target.value ? Number(e.target.value) : '';
                              next[i].terceroClienteId = val;
                              if (val !== '') next[i].modalidad = 'CREDITO';
                              setRenglones(next);
                            }}
                            className="w-full"
                          >
                            <option value="">44444 - Mostrador</option>
                            {clientes
                              .filter((c) => !c.esGenericoCaja)
                              .map((c) => (
                                <option key={c.id} value={c.id}>
                                  {c.codigo} - {c.nombre} [{c.nivelRiesgo}]
                                </option>
                              ))}
                          </select>
                        </td>
                        <td className="p-1">
                          <select
                            value={r.modoPrecio}
                            onChange={(e) => {
                              const next = [...renglones];
                              next[i].modoPrecio = e.target.value as 'UNITARIO' | 'TOTAL';
                              setRenglones(next);
                            }}
                            className="w-full"
                          >
                            <option value="UNITARIO">x Bulto</option>
                            <option value="TOTAL">Total</option>
                          </select>
                        </td>
                        <td className="p-1">
                          <input
                            type="number"
                            step="0.01"
                            value={r.valor}
                            onChange={(e) => {
                              const next = [...renglones];
                              next[i].valor = e.target.value;
                              setRenglones(next);
                            }}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' && i === renglones.length - 1) {
                                e.preventDefault();
                                setRenglones([...renglones, filaVacia()]);
                              }
                            }}
                            className="w-full"
                          />
                        </td>
                        <td className="p-1">
                          <select
                            value={r.modalidad}
                            onChange={(e) => {
                              const next = [...renglones];
                              next[i].modalidad = e.target.value as 'CONTADO' | 'CREDITO';
                              setRenglones(next);
                            }}
                            className="w-full"
                          >
                            <option value="CONTADO">CONTADO</option>
                            <option value="CREDITO">CREDITO</option>
                          </select>
                        </td>
                        <td className="p-1">
                          <select
                            value={r.medioPago}
                            onChange={(e) => {
                              const next = [...renglones];
                              next[i].medioPago = e.target.value as 'EFECTIVO' | 'TRANSFERENCIA';
                              setRenglones(next);
                            }}
                            className="w-full"
                          >
                            <option value="EFECTIVO">Efectivo</option>
                            <option value="TRANSFERENCIA">Transf</option>
                          </select>
                        </td>
                        <td className="p-1">
                          <input
                            type="number"
                            step="0.01"
                            disabled={r.modalidad === 'CONTADO'}
                            value={r.abonoInicial}
                            onChange={(e) => {
                              const next = [...renglones];
                              next[i].abonoInicial = e.target.value;
                              setRenglones(next);
                            }}
                            className="w-full disabled:bg-slate-100"
                          />
                        </td>
                        <td className="p-1 text-right font-mono font-bold">{formatCOP(sub)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="flex flex-wrap justify-between items-center gap-2">
              <button
                type="button"
                onClick={() => setRenglones([...renglones, filaVacia()])}
                className="px-3 py-1.5 bg-slate-200 hover:bg-slate-300 text-slate-800 text-xs font-bold rounded"
              >
                + Agregar Fila (o Enter al final)
              </button>
              <button
                type="button"
                onClick={guardarPlanilla}
                className="px-5 py-2 bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold rounded text-sm"
              >
                Confirmar y Guardar Ventas
              </button>
            </div>
          </div>
        </div>
      )}

      {tab === 'individual' && (
        <form onSubmit={guardarIndividual} className="bg-white p-4 rounded-lg border border-slate-200 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-5 gap-3">
            <select value={indClienteId} onChange={(e) => setIndClienteId(e.target.value)}>
              <option value="">44444 - Mostrador Contado</option>
              {clientes.filter((c) => !c.esGenericoCaja).map((c) => (
                <option key={c.id} value={c.id}>{c.codigo} - {c.nombre} [{c.nivelRiesgo}]</option>
              ))}
            </select>
            <select value={indModalidad} onChange={(e) => setIndModalidad(e.target.value as 'CONTADO' | 'CREDITO')}>
              <option value="CONTADO">CONTADO</option>
              <option value="CREDITO">CRÉDITO</option>
            </select>
            <select value={indMedio} onChange={(e) => setIndMedio(e.target.value as 'EFECTIVO' | 'TRANSFERENCIA')}>
              <option value="EFECTIVO">Efectivo</option>
              <option value="TRANSFERENCIA">Transferencia</option>
            </select>
            <input type="number" placeholder={`Abono Inicial ${modoMiles ? '(Mil)' : ''}`} value={indAbono} onChange={(e) => setIndAbono(e.target.value)} disabled={indModalidad === 'CONTADO'} />
            <input placeholder="Vendedor Ref. (Cuaderno)" value={indVendedor} onChange={(e) => setIndVendedor(e.target.value)} />
          </div>

          {indLineas.map((l, idx) => (
            <div key={idx} className="grid grid-cols-1 sm:grid-cols-5 gap-2">
              <select
                value={l.productoId}
                onChange={(e) => {
                  const n = [...indLineas];
                  n[idx].productoId = e.target.value;
                  setIndLineas(n);
                }}
              >
                <option value="">-- Producto --</option>
                {productos.map((p) => <option key={p.id} value={p.id}>{p.codigo} - {p.nombre} ({p.stockBultos})</option>)}
              </select>
              <input type="number" step="0.01" placeholder="Bultos" value={l.cantidadBultos} onChange={(e) => { const n = [...indLineas]; n[idx].cantidadBultos = e.target.value; setIndLineas(n); }} />
              <select value={l.modoPrecio} onChange={(e) => { const n = [...indLineas]; n[idx].modoPrecio = e.target.value as 'UNITARIO' | 'TOTAL'; setIndLineas(n); }}>
                <option value="UNITARIO">x Bulto</option>
                <option value="TOTAL">Total Exacto</option>
              </select>
              <input type="number" step="0.01" placeholder={modoMiles ? 'Valor (Mil)' : 'Valor'} value={l.valor} onChange={(e) => { const n = [...indLineas]; n[idx].valor = e.target.value; setIndLineas(n); }} />
              <input type="number" step="0.01" placeholder="Descuento" value={l.descuento} onChange={(e) => { const n = [...indLineas]; n[idx].descuento = e.target.value; setIndLineas(n); }} />
            </div>
          ))}

          <div className="flex justify-between">
            <button type="button" onClick={() => setIndLineas([...indLineas, { productoId: '', cantidadBultos: '', modoPrecio: 'UNITARIO', valor: '', descuento: '0' }])} className="px-3 py-1 bg-slate-200 rounded text-xs font-bold">
              + Línea (Sin límite)
            </button>
            <button type="submit" className="px-5 py-2 bg-amber-500 text-slate-950 font-bold rounded text-sm">
              Emitir Factura Individual
            </button>
          </div>
        </form>
      )}

      {tab === 'listado' && (
        <div className="space-y-4">
          {devVenta && (
            <div className="bg-amber-50 p-4 rounded-lg border-2 border-amber-400 space-y-3">
              <div className="flex justify-between items-center">
                <h3 className="font-bold text-sm">Devolución sobre {devVenta.consecutivo} — {devVenta.terceroCliente.nombre}</h3>
                <button onClick={() => setDevVenta(null)} className="text-xs px-2 py-1 bg-slate-200 rounded">Cerrar</button>
              </div>
              {devVenta.detalles.map((d) => (
                <div key={d.id} className="flex items-center justify-between gap-3 text-sm bg-white p-2 rounded border">
                  <span>{d.producto.nombre} (Vendidos: {d.cantidadBultos}, Devueltos: {d.cantidadDevuelta})</span>
                  <input
                    type="number"
                    step="0.01"
                    placeholder="Bultos a devolver"
                    value={devCants[d.id] ?? ''}
                    onChange={(e) => setDevCants({ ...devCants, [d.id]: e.target.value })}
                    className="w-36"
                  />
                </div>
              ))}
              <div className="flex gap-2">
                <input placeholder="Motivo de devolución *" value={devMotivo} onChange={(e) => setDevMotivo(e.target.value)} className="flex-1" />
                <button onClick={ejecutarDevolucion} className="px-4 py-1.5 bg-amber-600 text-white font-bold rounded text-xs">
                  Confirmar Devolución (DV)
                </button>
              </div>
            </div>
          )}

          <div className="bg-white rounded-lg border border-slate-200 overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-100 text-xs uppercase text-slate-600">
                <tr>
                  <th className="p-2.5">Consecutivo</th>
                  <th className="p-2.5">Fecha</th>
                  <th className="p-2.5">Cliente</th>
                  <th className="p-2.5">Modalidad</th>
                  <th className="p-2.5 text-right">Total</th>
                  <th className="p-2.5 text-right">Saldo</th>
                  <th className="p-2.5">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {ventas.map((v) => (
                  <tr key={v.id} className={v.estado === 'ANULADO' ? 'bg-red-50/50 text-slate-400 line-through' : ''}>
                    <td className="p-2.5 font-mono font-bold">{v.consecutivo}</td>
                    <td className="p-2.5">{v.fechaOperativa.slice(0, 10)}</td>
                    <td className="p-2.5">{v.terceroCliente.nombre}</td>
                    <td className="p-2.5 text-xs">{v.modalidad}</td>
                    <td className="p-2.5 text-right font-mono font-bold">{formatCOP(v.total)}</td>
                    <td className="p-2.5 text-right font-mono text-rose-700">{formatCOP(v.saldoPendiente)}</td>
                    <td className="p-2.5 flex gap-1.5">
                      <button onClick={() => openPdfInTab(`/pdf/venta/${v.id}`)} className="text-xs px-2 py-1 bg-slate-800 text-white rounded">
                        PDF
                      </button>
                      {v.estado === 'ACTIVO' && (
                        <>
                          <button onClick={() => setDevVenta(v)} className="text-xs px-2 py-1 bg-amber-600 text-white rounded">
                            Devolver
                          </button>
                          <button onClick={() => anularVenta(v.id, v.consecutivo)} className="text-xs px-2 py-1 bg-rose-600 text-white rounded">
                            Anular
                          </button>
                        </>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

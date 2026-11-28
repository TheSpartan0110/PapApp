import React, { useEffect, useMemo, useState } from 'react';
import { apiFetch, formatCOP, openPdfInTab } from '../api/client';
import { useAuth } from '../context/AuthContext';

interface Producto {
  id: number;
  codigo: string;
  nombre: string;
  variedadId: number;
  pesoBultoKg: string;
  absorbePorDefecto: boolean;
}

interface Tercero {
  id: number;
  codigo: string;
  nombre: string;
  esProveedor: boolean;
  esLavadero: boolean;
  esTransportador: boolean;
}

export function ViajesPage() {
  const { fechaOperativa, modoMiles } = useAuth();
  const [tab, setTab] = useState<'viaje' | 'directa'>('viaje');
  const [variedades, setVariedades] = useState<Array<{ id: number; nombre: string }>>([]);
  const [productos, setProductos] = useState<Producto[]>([]);
  const [terceros, setTerceros] = useState<Tercero[]>([]);
  const [viajes, setViajes] = useState<
    Array<{
      id: number;
      consecutivo: string;
      fechaOperativa: string;
      granTotalViaje: string;
      totalBultosLimpios: string;
      mermaLavadoBultos: string;
      estado: string;
      proveedor: { nombre: string };
      variedad: { nombre: string };
    }>
  >([]);
  const [comprasDir, setComprasDir] = useState<
    Array<{
      id: number;
      consecutivo: string;
      fechaOperativa: string;
      modalidad: string;
      total: string;
      saldoPendiente: string;
      estado: string;
      tercero: { nombre: string };
    }>
  >([]);

  // Estado Liquidación Viaje (Tramo 1 + Tramo 2 + Lav 1 + Lav 2 + Flete + Descargue)
  const [variedadId, setVariedadId] = useState<number>(0);
  const [proveedorId, setProveedorId] = useState<number>(0);
  const [modalidadPapa, setModalidadPapa] = useState<'CONTADO' | 'CREDITO'>('CREDITO');
  const [medioPagoPapa, setMedioPagoPapa] = useState<'EFECTIVO' | 'TRANSFERENCIA'>('EFECTIVO');
  const [bultosTramo1, setBultosTramo1] = useState('40');
  const [precioTramo1, setPrecioTramo1] = useState('120');
  const [bultosTramo2, setBultosTramo2] = useState('0');
  const [precioTramo2, setPrecioTramo2] = useState('0');

  const [lavadero1Id, setLavadero1Id] = useState<number | ''>('');
  const [modalidadLav1, setModalidadLav1] = useState<'CONTADO' | 'CREDITO'>('CREDITO');
  const [lav1Bultos50, setLav1Bultos50] = useState('0');
  const [lav1Bultos65, setLav1Bultos65] = useState('0');
  const [tarifa50, setTarifa50] = useState('4500');
  const [tarifa65, setTarifa65] = useState('3200');

  const [lavadero2Id, setLavadero2Id] = useState<number | ''>('');
  const [modalidadLav2, setModalidadLav2] = useState<'CONTADO' | 'CREDITO'>('CREDITO');
  const [lav2Bultos50, setLav2Bultos50] = useState('0');
  const [lav2Bultos65, setLav2Bultos65] = useState('0');

  const [transportadorId, setTransportadorId] = useState<number | ''>('');
  const [modalidadFlete, setModalidadFlete] = useState<'CONTADO' | 'CREDITO'>('CONTADO');
  const [totalFlete, setTotalFlete] = useState('0');
  const [terceroDescargueId, setTerceroDescargueId] = useState<number | ''>('');
  const [modalidadDescargue, setModalidadDescargue] = useState<'CONTADO' | 'CREDITO'>('CONTADO');
  const [tarifaDescargue, setTarifaDescargue] = useState('500');

  const [grid, setGrid] = useState<Record<number, { bultos: string; marcaX: boolean; precioBase: string }>>({});

  // Estado Compra Directa
  const [cdProvId, setCdProvId] = useState<number>(0);
  const [cdModalidad, setCdModalidad] = useState<'CONTADO' | 'CREDITO'>('CREDITO');
  const [cdMedio, setCdMedio] = useState<'EFECTIVO' | 'TRANSFERENCIA'>('EFECTIVO');
  const [cdLineas, setCdLineas] = useState<
    Array<{ productoId: string; cantidadBultos: string; modoPrecio: 'UNITARIO' | 'TOTAL'; valor: string }>
  >([{ productoId: '', cantidadBultos: '', modoPrecio: 'UNITARIO', valor: '' }]);

  const [msg, setMsg] = useState('');
  const mult = modoMiles ? 1000 : 1;

  const load = () => {
    apiFetch<{ configuracion: { tarifaLavada50Kg: string; tarifaLavada65Kg: string; tarifaDescargueBulto: string } }>('/configuracion')
      .then((c) => {
        setTarifa50(String(Number(c.configuracion.tarifaLavada50Kg)));
        setTarifa65(String(Number(c.configuracion.tarifaLavada65Kg)));
        setTarifaDescargue(String(Number(c.configuracion.tarifaDescargueBulto)));
      })
      .catch(() => {});
    apiFetch<{ items: Array<{ id: number; nombre: string }> }>('/productos/variedades').then((r) => {
      setVariedades(r.items);
      if (r.items.length > 0 && !variedadId) setVariedadId(r.items[0].id);
    });
    apiFetch<{ items: Producto[] }>('/productos').then((r) => setProductos(r.items));
    apiFetch<{ items: Tercero[] }>('/terceros').then((r) => setTerceros(r.items));
    apiFetch<{ items: typeof viajes }>('/viajes').then((r) => setViajes(r.items));
    apiFetch<{ items: typeof comprasDir }>('/compras/obligaciones?origen=COMPRA_DIRECTA').then((r) => setComprasDir(r.items));
  };

  useEffect(() => {
    load();
  }, []);

  const prodsVar = useMemo(() => productos.filter((p) => p.variedadId === variedadId), [productos, variedadId]);

  useEffect(() => {
    const next: typeof grid = {};
    for (const p of prodsVar) {
      next[p.id] = grid[p.id] ?? { bultos: '', marcaX: p.absorbePorDefecto, precioBase: '' };
    }
    setGrid(next);
  }, [variedadId, prodsVar.length]);

  const bultosSucios = (Number(bultosTramo1) || 0) + (Number(bultosTramo2) || 0);
  const totalPapaSucia =
    (Number(bultosTramo1) || 0) * ((Number(precioTramo1) || 0) * mult) +
    (Number(bultosTramo2) || 0) * ((Number(precioTramo2) || 0) * mult);
  const totalLav1 = lavadero1Id
    ? (Number(lav1Bultos50) || 0) * (Number(tarifa50) || 0) + (Number(lav1Bultos65) || 0) * (Number(tarifa65) || 0)
    : 0;
  const totalLav2 = lavadero2Id
    ? (Number(lav2Bultos50) || 0) * (Number(tarifa50) || 0) + (Number(lav2Bultos65) || 0) * (Number(tarifa65) || 0)
    : 0;
  const fleteVal = transportadorId ? (Number(totalFlete) || 0) * mult : 0;
  const descVal = terceroDescargueId ? bultosSucios * (Number(tarifaDescargue) || 0) : 0;
  const granTotal = totalPapaSucia + totalLav1 + totalLav2 + fleteVal + descVal;

  const { sumaSinX, bultosConX, totalLimpios, limpios50, limpios65 } = useMemo(() => {
    let sinX = 0;
    let conX = 0;
    let limp = 0;
    let b50 = 0;
    let b65 = 0;
    for (const p of prodsVar) {
      const row = grid[p.id];
      if (!row) continue;
      const b = Number(row.bultos) || 0;
      if (b <= 0) continue;
      limp += b;
      if (Number(p.pesoBultoKg) >= 60) b65 += b;
      else b50 += b;
      if (row.marcaX) conX += b;
      else sinX += b * ((Number(row.precioBase) || 0) * mult);
    }
    return { sumaSinX: sinX, bultosConX: conX, totalLimpios: limp, limpios50: b50, limpios65: b65 };
  }, [grid, prodsVar, mult]);

  const costoUnitarioX = bultosConX > 0 ? Math.max(0, (granTotal - sumaSinX) / bultosConX) : 0;

  const sugerirLavada1 = () => {
    setLav1Bultos50(String(limpios50));
    setLav1Bultos65(String(limpios65));
  };

  const guardarViaje = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg('');
    try {
      const detalles = prodsVar
        .filter((p) => Number(grid[p.id]?.bultos) > 0)
        .map((p) => ({
          productoId: p.id,
          cantidadBultos: Number(grid[p.id].bultos),
          marcaAbsorcionX: grid[p.id].marcaX,
          precioBase: (Number(grid[p.id].precioBase) || 0) * mult,
        }));

      const res = await apiFetch<{ item: { consecutivo: string } }>('/viajes', {
        method: 'POST',
        body: JSON.stringify({
          fechaOperativa,
          variedadId,
          proveedorId,
          modalidadPapa,
          medioPagoPapa,
          bultosTramo1: Number(bultosTramo1),
          precioTramo1: (Number(precioTramo1) || 0) * mult,
          bultosTramo2: Number(bultosTramo2) || 0,
          precioTramo2: (Number(precioTramo2) || 0) * mult,
          lavadero1Id: lavadero1Id || null,
          modalidadLav1,
          lav1Bultos50: Number(lav1Bultos50) || 0,
          lav1Tarifa50: Number(tarifa50) || 0,
          lav1Bultos65: Number(lav1Bultos65) || 0,
          lav1Tarifa65: Number(tarifa65) || 0,
          lavadero2Id: lavadero2Id || null,
          modalidadLav2,
          lav2Bultos50: Number(lav2Bultos50) || 0,
          lav2Tarifa50: Number(tarifa50) || 0,
          lav2Bultos65: Number(lav2Bultos65) || 0,
          lav2Tarifa65: Number(tarifa65) || 0,
          transportadorId: transportadorId || null,
          modalidadFlete,
          totalFlete: fleteVal,
          terceroDescargueId: terceroDescargueId || null,
          modalidadDescargue,
          tarifaDescargue: Number(tarifaDescargue) || 0,
          detalles,
        }),
      });
      setMsg(`Viaje ${res.item.consecutivo} liquidado y cargado al inventario.`);
      load();
    } catch (err) {
      setMsg((err as Error).message);
    }
  };

  const guardarCompraDirecta = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg('');
    try {
      const detalles = cdLineas
        .filter((l) => l.productoId && Number(l.cantidadBultos) > 0)
        .map((l) => ({
          productoId: Number(l.productoId),
          cantidadBultos: Number(l.cantidadBultos),
          modoPrecio: l.modoPrecio,
          valor: (Number(l.valor) || 0) * mult,
          descuento: 0,
        }));
      const res = await apiFetch<{ item: { consecutivo: string } }>('/compras/directas', {
        method: 'POST',
        body: JSON.stringify({
          fechaOperativa,
          terceroId: cdProvId,
          modalidad: cdModalidad,
          medioPago: cdMedio,
          detalles,
        }),
      });
      setCdLineas([{ productoId: '', cantidadBultos: '', modoPrecio: 'UNITARIO', valor: '' }]);
      setMsg(`Compra Directa ${res.item.consecutivo} registrada.`);
      load();
    } catch (err) {
      setMsg((err as Error).message);
    }
  };

  const anularViaje = async (id: number, consecutivo: string) => {
    const motivo = window.prompt(`Motivo obligatorio para anular ${consecutivo}:`);
    if (!motivo || motivo.trim().length < 3) return;
    try {
      await apiFetch(`/viajes/${id}/anular`, {
        method: 'POST',
        body: JSON.stringify({ motivo, modoCajaCerrada: 'REABRIR_FECHA' }),
      });
      setMsg(`Viaje ${consecutivo} anulado.`);
      load();
    } catch (err) {
      setMsg((err as Error).message);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-xl font-bold text-slate-900">Recepción de Viajes (`PP`) y Compras Directas (`CP`)</h1>
        <div className="flex gap-2">
          <button
            onClick={() => setTab('viaje')}
            className={`px-3 py-1.5 rounded text-xs font-bold ${tab === 'viaje' ? 'bg-amber-500 text-slate-950' : 'bg-slate-200 text-slate-700'}`}
          >
            Liquidación de Viaje (PP)
          </button>
          <button
            onClick={() => setTab('directa')}
            className={`px-3 py-1.5 rounded text-xs font-bold ${tab === 'directa' ? 'bg-amber-500 text-slate-950' : 'bg-slate-200 text-slate-700'}`}
          >
            Compra Directa Limpia (CP)
          </button>
        </div>
      </div>

      {msg && <div className="p-2.5 bg-amber-50 border border-amber-300 rounded text-sm">{msg}</div>}

      {tab === 'viaje' ? (
        <>
          <form onSubmit={guardarViaje} className="bg-white p-4 rounded-lg border border-slate-200 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-6 gap-3">
              <div>
                <label className="block text-xs text-slate-600 mb-1">Variedad</label>
                <select value={variedadId} onChange={(e) => setVariedadId(Number(e.target.value))} className="w-full">
                  {variedades.map((v) => <option key={v.id} value={v.id}>{v.nombre}</option>)}
                </select>
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs text-slate-600 mb-1">Proveedor Papa Sucia *</label>
                <select value={proveedorId} onChange={(e) => setProveedorId(Number(e.target.value))} className="w-full" required>
                  <option value={0}>-- Seleccionar --</option>
                  {terceros.filter((t) => t.esProveedor).map((t) => <option key={t.id} value={t.id}>{t.codigo} - {t.nombre}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-xs text-slate-600 mb-1">Modalidad / Medio</label>
                <div className="flex gap-1">
                  <select value={modalidadPapa} onChange={(e) => setModalidadPapa(e.target.value as 'CONTADO' | 'CREDITO')} className="w-1/2">
                    <option value="CREDITO">CRÉDITO</option>
                    <option value="CONTADO">CONTADO</option>
                  </select>
                  <select value={medioPagoPapa} onChange={(e) => setMedioPagoPapa(e.target.value as 'EFECTIVO' | 'TRANSFERENCIA')} className="w-1/2">
                    <option value="EFECTIVO">Ef.</option>
                    <option value="TRANSFERENCIA">Tr.</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-xs text-slate-600 mb-1">Tramo 1 (Btos / {modoMiles ? 'Mil' : '$'})</label>
                <div className="flex gap-1">
                  <input type="number" step="0.01" value={bultosTramo1} onChange={(e) => setBultosTramo1(e.target.value)} className="w-1/2" required />
                  <input type="number" step="0.01" value={precioTramo1} onChange={(e) => setPrecioTramo1(e.target.value)} className="w-1/2" required />
                </div>
              </div>
              <div>
                <label className="block text-xs text-slate-600 mb-1">Tramo 2 Opcional</label>
                <div className="flex gap-1">
                  <input type="number" step="0.01" value={bultosTramo2} onChange={(e) => setBultosTramo2(e.target.value)} className="w-1/2" />
                  <input type="number" step="0.01" value={precioTramo2} onChange={(e) => setPrecioTramo2(e.target.value)} className="w-1/2" />
                </div>
              </div>
            </div>

            {/* Lavaderos 1 y 2 + Flete + Descargue */}
            <div className="grid grid-cols-1 sm:grid-cols-6 gap-3 bg-slate-50 p-3 rounded border text-xs">
              <div className="sm:col-span-2">
                <label className="block text-slate-600 mb-1">Lavadero 1 / Modalidad</label>
                <div className="flex gap-1">
                  <select value={lavadero1Id} onChange={(e) => setLavadero1Id(e.target.value ? Number(e.target.value) : '')} className="w-2/3">
                    <option value="">Sin lavadero 1</option>
                    {terceros.filter((t) => t.esLavadero).map((t) => <option key={t.id} value={t.id}>{t.nombre}</option>)}
                  </select>
                  <select value={modalidadLav1} onChange={(e) => setModalidadLav1(e.target.value as 'CONTADO' | 'CREDITO')} className="w-1/3">
                    <option value="CREDITO">CRÉD</option>
                    <option value="CONTADO">CONT</option>
                  </select>
                </div>
                <div className="flex gap-1 mt-1">
                  <input type="number" step="0.01" value={lav1Bultos50} onChange={(e) => setLav1Bultos50(e.target.value)} className="w-1/2" placeholder="Btos 50Kg" />
                  <input type="number" step="0.01" value={lav1Bultos65} onChange={(e) => setLav1Bultos65(e.target.value)} className="w-1/2" placeholder="Btos 65Kg" />
                </div>
              </div>

              <div className="sm:col-span-2">
                <label className="block text-slate-600 mb-1">Lavadero 2 (Opcional) / Modalidad</label>
                <div className="flex gap-1">
                  <select value={lavadero2Id} onChange={(e) => setLavadero2Id(e.target.value ? Number(e.target.value) : '')} className="w-2/3">
                    <option value="">Sin lavadero 2</option>
                    {terceros.filter((t) => t.esLavadero).map((t) => <option key={t.id} value={t.id}>{t.nombre}</option>)}
                  </select>
                  <select value={modalidadLav2} onChange={(e) => setModalidadLav2(e.target.value as 'CONTADO' | 'CREDITO')} className="w-1/3">
                    <option value="CREDITO">CRÉD</option>
                    <option value="CONTADO">CONT</option>
                  </select>
                </div>
                <div className="flex gap-1 mt-1">
                  <input type="number" step="0.01" value={lav2Bultos50} onChange={(e) => setLav2Bultos50(e.target.value)} className="w-1/2" placeholder="Btos 50Kg" />
                  <input type="number" step="0.01" value={lav2Bultos65} onChange={(e) => setLav2Bultos65(e.target.value)} className="w-1/2" placeholder="Btos 65Kg" />
                </div>
              </div>

              <div>
                <label className="block text-slate-600 mb-1">Tarifas 50Kg / 65Kg</label>
                <div className="flex gap-1">
                  <input type="number" value={tarifa50} onChange={(e) => setTarifa50(e.target.value)} className="w-1/2" />
                  <input type="number" value={tarifa65} onChange={(e) => setTarifa65(e.target.value)} className="w-1/2" />
                </div>
                <button type="button" onClick={sugerirLavada1} className="mt-1 w-full py-1 bg-slate-200 hover:bg-slate-300 rounded font-bold">
                  Auto-llenar Lav1 ({limpios50}/{limpios65})
                </button>
              </div>

              <div>
                <label className="block text-slate-600 mb-1">Flete / Descargue</label>
                <div className="flex gap-1">
                  <select value={transportadorId} onChange={(e) => setTransportadorId(e.target.value ? Number(e.target.value) : '')} className="w-1/2">
                    <option value="">Flete: No</option>
                    {terceros.filter((t) => t.esTransportador).map((t) => <option key={t.id} value={t.id}>{t.nombre}</option>)}
                  </select>
                  <input type="number" value={totalFlete} onChange={(e) => setTotalFlete(e.target.value)} className="w-1/4" placeholder="Val" />
                  <select value={modalidadFlete} onChange={(e) => setModalidadFlete(e.target.value as 'CONTADO' | 'CREDITO')} className="w-1/4">
                    <option value="CONTADO">C</option>
                    <option value="CREDITO">CR</option>
                  </select>
                </div>
                <div className="flex gap-1 mt-1">
                  <select value={terceroDescargueId} onChange={(e) => setTerceroDescargueId(e.target.value ? Number(e.target.value) : '')} className="w-1/2">
                    <option value="">Desc: No</option>
                    {terceros.map((t) => <option key={t.id} value={t.id}>{t.nombre}</option>)}
                  </select>
                  <input type="number" value={tarifaDescargue} onChange={(e) => setTarifaDescargue(e.target.value)} className="w-1/4" />
                  <select value={modalidadDescargue} onChange={(e) => setModalidadDescargue(e.target.value as 'CONTADO' | 'CREDITO')} className="w-1/4">
                    <option value="CONTADO">C</option>
                    <option value="CREDITO">CR</option>
                  </select>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 bg-amber-50 p-3 rounded border border-amber-200 text-sm">
              <div>Gran Total Viaje: <strong>{formatCOP(granTotal)}</strong></div>
              <div>Limpios: <strong>{totalLimpios.toFixed(2)}</strong> / Sucios: {bultosSucios.toFixed(2)} (Merma: {(bultosSucios - totalLimpios).toFixed(2)})</div>
              <div>Costo Unit. Marca X: <strong>{formatCOP(costoUnitarioX)}</strong></div>
              <div className={`font-bold ${sumaSinX <= granTotal && (granTotal - sumaSinX === 0 || bultosConX > 0) ? 'text-emerald-700' : 'text-rose-700'}`}>
                {sumaSinX <= granTotal && (granTotal - sumaSinX === 0 || bultosConX > 0) ? 'PRESUPUESTO AJUSTADO ✓' : 'REVISAR MARCA X'}
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-slate-100 text-xs uppercase text-slate-600">
                  <tr>
                    <th className="p-2 text-left">Referencia</th>
                    <th className="p-2 w-28">Bultos</th>
                    <th className="p-2 w-16 text-center">Marca X</th>
                    <th className="p-2 w-36">Precio Base {modoMiles ? '(Miles)' : ''}</th>
                    <th className="p-2 text-right">Costo Final/Bulto</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {prodsVar.map((p) => {
                    const row = grid[p.id] ?? { bultos: '', marcaX: false, precioBase: '' };
                    const unitFinal = row.marcaX ? costoUnitarioX : (Number(row.precioBase) || 0) * mult;
                    return (
                      <tr key={p.id}>
                        <td className="p-1.5 font-medium">{p.codigo} - {p.nombre}</td>
                        <td className="p-1.5">
                          <input
                            type="number"
                            step="0.01"
                            value={row.bultos}
                            onChange={(e) => setGrid({ ...grid, [p.id]: { ...row, bultos: e.target.value } })}
                            className="w-full"
                          />
                        </td>
                        <td className="p-1.5 text-center">
                          <input
                            type="checkbox"
                            checked={row.marcaX}
                            onChange={(e) => setGrid({ ...grid, [p.id]: { ...row, marcaX: e.target.checked } })}
                          />
                        </td>
                        <td className="p-1.5">
                          <input
                            type="number"
                            step="0.01"
                            disabled={row.marcaX}
                            value={row.precioBase}
                            onChange={(e) => setGrid({ ...grid, [p.id]: { ...row, precioBase: e.target.value } })}
                            className="w-full disabled:bg-slate-100"
                          />
                        </td>
                        <td className="p-1.5 text-right font-mono">{Number(row.bultos) > 0 ? formatCOP(unitFinal) : '-'}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <button type="submit" className="px-5 py-2 bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold rounded text-sm">
              Guardar Liquidación de Viaje
            </button>
          </form>

          <div className="bg-white rounded-lg border border-slate-200 overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-100 text-xs uppercase text-slate-600">
                <tr>
                  <th className="p-2.5">Consecutivo</th>
                  <th className="p-2.5">Fecha</th>
                  <th className="p-2.5">Proveedor</th>
                  <th className="p-2.5">Variedad</th>
                  <th className="p-2.5 text-right">Limpios / Merma</th>
                  <th className="p-2.5 text-right">Gran Total</th>
                  <th className="p-2.5">Estado</th>
                  <th className="p-2.5">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {viajes.map((v) => (
                  <tr key={v.id} className={v.estado === 'ANULADO' ? 'bg-red-50/50 text-slate-400 line-through' : ''}>
                    <td className="p-2.5 font-mono font-bold">{v.consecutivo}</td>
                    <td className="p-2.5">{v.fechaOperativa.slice(0, 10)}</td>
                    <td className="p-2.5">{v.proveedor.nombre}</td>
                    <td className="p-2.5">{v.variedad.nombre}</td>
                    <td className="p-2.5 text-right font-mono">{v.totalBultosLimpios} ({v.mermaLavadoBultos})</td>
                    <td className="p-2.5 text-right font-mono font-bold">{formatCOP(v.granTotalViaje)}</td>
                    <td className="p-2.5 text-xs">{v.estado}</td>
                    <td className="p-2.5 flex gap-1.5">
                      <button onClick={() => openPdfInTab(`/pdf/viaje/${v.id}`)} className="text-xs px-2 py-1 bg-slate-800 text-white rounded">
                        PDF
                      </button>
                      {v.estado === 'ACTIVO' && (
                        <button onClick={() => anularViaje(v.id, v.consecutivo)} className="text-xs px-2 py-1 bg-rose-600 text-white rounded">
                          Anular
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      ) : (
        <div className="space-y-4">
          <form onSubmit={guardarCompraDirecta} className="bg-white p-4 rounded-lg border border-slate-200 space-y-3">
            <h2 className="font-bold text-sm text-slate-800">Nueva Compra Directa de Papa Ya Clasificada</h2>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <select value={cdProvId} onChange={(e) => setCdProvId(Number(e.target.value))} required>
                <option value={0}>-- Proveedor --</option>
                {terceros.filter((t) => t.esProveedor).map((t) => <option key={t.id} value={t.id}>{t.codigo} - {t.nombre}</option>)}
              </select>
              <select value={cdModalidad} onChange={(e) => setCdModalidad(e.target.value as 'CONTADO' | 'CREDITO')}>
                <option value="CREDITO">CRÉDITO</option>
                <option value="CONTADO">CONTADO</option>
              </select>
              <select value={cdMedio} onChange={(e) => setCdMedio(e.target.value as 'EFECTIVO' | 'TRANSFERENCIA')}>
                <option value="EFECTIVO">Efectivo</option>
                <option value="TRANSFERENCIA">Transferencia</option>
              </select>
            </div>

            {cdLineas.map((l, idx) => (
              <div key={idx} className="grid grid-cols-1 sm:grid-cols-4 gap-2">
                <select
                  value={l.productoId}
                  onChange={(e) => {
                    const n = [...cdLineas];
                    n[idx].productoId = e.target.value;
                    setCdLineas(n);
                  }}
                >
                  <option value="">-- Producto --</option>
                  {productos.map((p) => <option key={p.id} value={p.id}>{p.codigo} - {p.nombre}</option>)}
                </select>
                <input
                  type="number"
                  step="0.01"
                  placeholder="Bultos"
                  value={l.cantidadBultos}
                  onChange={(e) => {
                    const n = [...cdLineas];
                    n[idx].cantidadBultos = e.target.value;
                    setCdLineas(n);
                  }}
                />
                <select
                  value={l.modoPrecio}
                  onChange={(e) => {
                    const n = [...cdLineas];
                    n[idx].modoPrecio = e.target.value as 'UNITARIO' | 'TOTAL';
                    setCdLineas(n);
                  }}
                >
                  <option value="UNITARIO">Precio x Bulto</option>
                  <option value="TOTAL">Valor Total Exacto</option>
                </select>
                <input
                  type="number"
                  step="0.01"
                  placeholder={modoMiles ? 'Valor (Miles)' : 'Valor'}
                  value={l.valor}
                  onChange={(e) => {
                    const n = [...cdLineas];
                    n[idx].valor = e.target.value;
                    setCdLineas(n);
                  }}
                />
              </div>
            ))}

            <div className="flex justify-between">
              <button
                type="button"
                onClick={() => setCdLineas([...cdLineas, { productoId: '', cantidadBultos: '', modoPrecio: 'UNITARIO', valor: '' }])}
                className="px-3 py-1 bg-slate-200 rounded text-xs font-bold"
              >
                + Línea
              </button>
              <button type="submit" className="px-5 py-2 bg-amber-500 text-slate-950 font-bold rounded text-sm">
                Guardar Compra Directa
              </button>
            </div>
          </form>

          <div className="bg-white rounded-lg border border-slate-200 overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-100 text-xs uppercase text-slate-600">
                <tr>
                  <th className="p-2.5">CP</th>
                  <th className="p-2.5">Fecha</th>
                  <th className="p-2.5">Proveedor</th>
                  <th className="p-2.5 text-right">Total</th>
                  <th className="p-2.5 text-right">Saldo</th>
                  <th className="p-2.5">PDF</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {comprasDir.map((c) => (
                  <tr key={c.id}>
                    <td className="p-2.5 font-mono font-bold">{c.consecutivo}</td>
                    <td className="p-2.5">{c.fechaOperativa.slice(0, 10)}</td>
                    <td className="p-2.5">{c.tercero.nombre}</td>
                    <td className="p-2.5 text-right font-mono">{formatCOP(c.total)}</td>
                    <td className="p-2.5 text-right font-mono text-rose-700">{formatCOP(c.saldoPendiente)}</td>
                    <td className="p-2.5">
                      <button onClick={() => openPdfInTab(`/pdf/obligacion/${c.id}`)} className="text-xs px-2 py-1 bg-slate-800 text-white rounded">
                        PDF
                      </button>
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

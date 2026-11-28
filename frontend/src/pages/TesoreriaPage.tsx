import { useEffect, useState } from 'react';
import { apiFetch, formatCOP, openPdfInTab } from '../api/client';
import { useAuth } from '../context/AuthContext';

interface Tercero {
  id: number;
  codigo: string;
  nombre: string;
  saldoPorCobrar: string;
  saldoPorPagar: string;
}

interface Prestamo {
  id: number;
  consecutivo: string;
  tipo: 'POR_COBRAR' | 'POR_PAGAR';
  fechaOperativa: string;
  montoPrincipal: string;
  saldoCapital: string;
  tercero: { nombre: string };
}

export function TesoreriaPage() {
  const { fechaOperativa, modoMiles } = useAuth();
  const [tab, setTab] = useState<'planilla' | 'cruces' | 'prestamos' | 'historial'>('planilla');
  const [terceros, setTerceros] = useState<Tercero[]>([]);
  const [prestamos, setPrestamos] = useState<Prestamo[]>([]);
  const [abonosHist, setAbonosHist] = useState<Array<{ id: number; consecutivo: string; fechaOperativa: string; montoRecibido: string; estado: string; terceroCliente: { nombre: string } }>>([]);
  const [pagosHist, setPagosHist] = useState<Array<{ id: number; consecutivo: string; fechaOperativa: string; montoPagado: string; estado: string; tercero: { nombre: string } }>>([]);

  const [abonos, setAbonos] = useState<Array<{ terceroClienteId: string; monto: string; descuento: string; medio: 'EFECTIVO' | 'TRANSFERENCIA' }>>([
    { terceroClienteId: '', monto: '', descuento: '0', medio: 'EFECTIVO' },
  ]);
  const [pagos, setPagos] = useState<Array<{ terceroId: string; monto: string; descuento: string; medio: 'EFECTIVO' | 'TRANSFERENCIA' }>>([
    { terceroId: '', monto: '', descuento: '0', medio: 'EFECTIVO' },
  ]);
  const [gastos, setGastos] = useState<Array<{ descripcion: string; subcategoria: string; monto: string; medio: 'EFECTIVO' | 'TRANSFERENCIA' }>>([
    { descripcion: '', subcategoria: 'Salarios / Jornales', monto: '', medio: 'EFECTIVO' },
  ]);

  const [cruceTerceroId, setCruceTerceroId] = useState('');
  const [cruceMonto, setCruceMonto] = useState('');

  // Préstamos
  const [prTipo, setPrTipo] = useState<'POR_COBRAR' | 'POR_PAGAR'>('POR_COBRAR');
  const [prTerceroId, setPrTerceroId] = useState('');
  const [prMonto, setPrMonto] = useState('');
  const [prMedio, setPrMedio] = useState<'EFECTIVO' | 'TRANSFERENCIA'>('EFECTIVO');
  const [prEnCaja, setPrEnCaja] = useState(true);

  const [msg, setMsg] = useState('');
  const mult = modoMiles ? 1000 : 1;

  const load = () => {
    apiFetch<{ items: Tercero[] }>('/terceros?activo=true').then((r) => setTerceros(r.items));
    apiFetch<{ items: Prestamo[] }>('/prestamos').then((r) => setPrestamos(r.items));
    apiFetch<{ items: typeof abonosHist }>('/tesoreria/abonos-clientes').then((r) => setAbonosHist(r.items));
    apiFetch<{ items: typeof pagosHist }>('/tesoreria/pagos-terceros').then((r) => setPagosHist(r.items));
  };
  useEffect(() => {
    load();
  }, []);

  const guardarLote = async () => {
    setMsg('');
    try {
      const abonosClientes = abonos
        .filter((a) => a.terceroClienteId && (Number(a.monto) > 0 || Number(a.descuento) > 0))
        .map((a) => ({
          terceroClienteId: Number(a.terceroClienteId),
          montoRecibido: (Number(a.monto) || 0) * mult,
          descuentoProntoPago: (Number(a.descuento) || 0) * mult,
          medioPago: a.medio,
        }));

      const pagosTerceros = pagos
        .filter((p) => p.terceroId && (Number(p.monto) > 0 || Number(p.descuento) > 0))
        .map((p) => ({
          terceroId: Number(p.terceroId),
          montoPagado: (Number(p.monto) || 0) * mult,
          descuentoProntoPago: (Number(p.descuento) || 0) * mult,
          medioPago: p.medio,
        }));

      const movimientosManuales = gastos
        .filter((g) => g.descripcion.trim() && Number(g.monto) > 0)
        .map((g) => ({
          tipo: 'EGRESO' as const,
          medioPago: g.medio,
          categoria: 'GASTO_OPERATIVO' as const,
          subcategoria: g.subcategoria,
          monto: Number(g.monto) * mult,
          descripcion: g.descripcion.trim(),
        }));

      const res = await apiFetch<{ abonos: unknown[]; pagos: unknown[]; manuales: unknown[] }>('/tesoreria/lote', {
        method: 'POST',
        body: JSON.stringify({ fechaOperativa, abonosClientes, pagosTerceros, movimientosManuales }),
      });

      setAbonos([{ terceroClienteId: '', monto: '', descuento: '0', medio: 'EFECTIVO' }]);
      setPagos([{ terceroId: '', monto: '', descuento: '0', medio: 'EFECTIVO' }]);
      setGastos([{ descripcion: '', subcategoria: 'Salarios / Jornales', monto: '', medio: 'EFECTIVO' }]);
      setMsg(`Tesorería aplicada (FIFO): ${res.abonos.length} recaudos, ${res.pagos.length} pagos, ${res.manuales.length} gastos.`);
      load();
    } catch (err) {
      setMsg((err as Error).message);
    }
  };

  const ejecutarCruce = async () => {
    setMsg('');
    try {
      const res = await apiFetch<{ item: { consecutivo: string; montoCruzado: string } }>('/cruces', {
        method: 'POST',
        body: JSON.stringify({
          fechaOperativa,
          terceroId: Number(cruceTerceroId),
          montoCruzar: Number(cruceMonto) * mult,
        }),
      });
      setCruceMonto('');
      setMsg(`Cruce ${res.item.consecutivo} aplicado por ${formatCOP(res.item.montoCruzado)}.`);
      load();
    } catch (err) {
      setMsg((err as Error).message);
    }
  };

  const crearPrestamo = async () => {
    setMsg('');
    try {
      const res = await apiFetch<{ item: { consecutivo: string } }>('/prestamos', {
        method: 'POST',
        body: JSON.stringify({
          fechaOperativa,
          tipo: prTipo,
          terceroId: Number(prTerceroId),
          montoPrincipal: Number(prMonto) * mult,
          desembolsoEnCaja: prEnCaja,
          medioPago: prMedio,
        }),
      });
      setPrMonto('');
      setMsg(`Préstamo ${res.item.consecutivo} creado.`);
      load();
    } catch (err) {
      setMsg((err as Error).message);
    }
  };

  const abonarPrestamo = async (p: Prestamo) => {
    const capStr = window.prompt(`Abono a CAPITAL para ${p.consecutivo} (${modoMiles ? 'en miles' : 'en pesos'}):`, '0');
    if (capStr === null) return;
    const intStr = window.prompt(`INTERESES (${modoMiles ? 'en miles' : 'en pesos'}):`, '0') ?? '0';
    try {
      await apiFetch(`/prestamos/${p.id}/abonos`, {
        method: 'POST',
        body: JSON.stringify({
          fechaOperativa,
          abonoCapital: Number(capStr) * mult,
          montoIntereses: Number(intStr) * mult,
          medioPago: 'EFECTIVO',
        }),
      });
      setMsg(`Abono aplicado al préstamo ${p.consecutivo}.`);
      load();
    } catch (err) {
      setMsg((err as Error).message);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap justify-between items-center gap-3">
        <h1 className="text-xl font-bold text-slate-900">Tesorería Rápida (FIFO), Cruces y Préstamos</h1>
        <div className="flex gap-2">
          <button onClick={() => setTab('planilla')} className={`px-3 py-1.5 rounded text-xs font-bold ${tab === 'planilla' ? 'bg-amber-500 text-slate-950' : 'bg-slate-200'}`}>Planilla Día</button>
          <button onClick={() => setTab('cruces')} className={`px-3 py-1.5 rounded text-xs font-bold ${tab === 'cruces' ? 'bg-amber-500 text-slate-950' : 'bg-slate-200'}`}>Cruces CxC/CxP</button>
          <button onClick={() => setTab('prestamos')} className={`px-3 py-1.5 rounded text-xs font-bold ${tab === 'prestamos' ? 'bg-amber-500 text-slate-950' : 'bg-slate-200'}`}>Préstamos</button>
          <button onClick={() => setTab('historial')} className={`px-3 py-1.5 rounded text-xs font-bold ${tab === 'historial' ? 'bg-amber-500 text-slate-950' : 'bg-slate-200'}`}>Recibos / Egresos</button>
        </div>
      </div>

      {msg && <div className="p-2.5 bg-amber-50 border border-amber-300 rounded text-sm">{msg}</div>}

      {tab === 'planilla' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="bg-white p-4 rounded-lg border border-slate-200 space-y-3">
              <h2 className="font-bold text-sm text-emerald-800">Recaudos de Clientes (FIFO Automático)</h2>
              {abonos.map((a, i) => (
                <div key={i} className="grid grid-cols-12 gap-1.5">
                  <select value={a.terceroClienteId} onChange={(e) => { const n = [...abonos]; n[i].terceroClienteId = e.target.value; setAbonos(n); }} className="col-span-5">
                    <option value="">-- Cliente --</option>
                    {terceros.filter((t) => Number(t.saldoPorCobrar) > 0).map((t) => (
                      <option key={t.id} value={t.id}>{t.nombre} ({formatCOP(t.saldoPorCobrar)})</option>
                    ))}
                  </select>
                  <input type="number" placeholder={modoMiles ? 'Recib (Mil)' : 'Recib'} value={a.monto} onChange={(e) => { const n = [...abonos]; n[i].monto = e.target.value; setAbonos(n); }} className="col-span-3" />
                  <input type="number" placeholder="Dcto" value={a.descuento} onChange={(e) => { const n = [...abonos]; n[i].descuento = e.target.value; setAbonos(n); }} className="col-span-2" />
                  <select value={a.medio} onChange={(e) => { const n = [...abonos]; n[i].medio = e.target.value as 'EFECTIVO' | 'TRANSFERENCIA'; setAbonos(n); }} className="col-span-2">
                    <option value="EFECTIVO">Ef</option>
                    <option value="TRANSFERENCIA">Tr</option>
                  </select>
                </div>
              ))}
              <button onClick={() => setAbonos([...abonos, { terceroClienteId: '', monto: '', descuento: '0', medio: 'EFECTIVO' }])} className="text-xs px-2.5 py-1 bg-slate-100 rounded font-bold">+ Otro Recaudo</button>
            </div>

            <div className="bg-white p-4 rounded-lg border border-slate-200 space-y-3">
              <h2 className="font-bold text-sm text-rose-800">Pagos a Proveedores / Lavaderos (FIFO)</h2>
              {pagos.map((p, i) => (
                <div key={i} className="grid grid-cols-12 gap-1.5">
                  <select value={p.terceroId} onChange={(e) => { const n = [...pagos]; n[i].terceroId = e.target.value; setPagos(n); }} className="col-span-5">
                    <option value="">-- Acreedor --</option>
                    {terceros.filter((t) => Number(t.saldoPorPagar) > 0).map((t) => (
                      <option key={t.id} value={t.id}>{t.nombre} ({formatCOP(t.saldoPorPagar)})</option>
                    ))}
                  </select>
                  <input type="number" placeholder={modoMiles ? 'Pago (Mil)' : 'Pago'} value={p.monto} onChange={(e) => { const n = [...pagos]; n[i].monto = e.target.value; setPagos(n); }} className="col-span-3" />
                  <input type="number" placeholder="Dcto" value={p.descuento} onChange={(e) => { const n = [...pagos]; n[i].descuento = e.target.value; setPagos(n); }} className="col-span-2" />
                  <select value={p.medio} onChange={(e) => { const n = [...pagos]; n[i].medio = e.target.value as 'EFECTIVO' | 'TRANSFERENCIA'; setPagos(n); }} className="col-span-2">
                    <option value="EFECTIVO">Ef</option>
                    <option value="TRANSFERENCIA">Tr</option>
                  </select>
                </div>
              ))}
              <button onClick={() => setPagos([...pagos, { terceroId: '', monto: '', descuento: '0', medio: 'EFECTIVO' }])} className="text-xs px-2.5 py-1 bg-slate-100 rounded font-bold">+ Otro Pago</button>
            </div>
          </div>

          <div className="bg-white p-4 rounded-lg border border-slate-200 space-y-3">
            <h2 className="font-bold text-sm text-slate-800">Gastos Operativos Directos</h2>
            {gastos.map((g, i) => (
              <div key={i} className="grid grid-cols-1 sm:grid-cols-4 gap-2">
                <input placeholder="Descripción (ej. Pasada camión)" value={g.descripcion} onChange={(e) => { const n = [...gastos]; n[i].descripcion = e.target.value; setGastos(n); }} />
                <select value={g.subcategoria} onChange={(e) => { const n = [...gastos]; n[i].subcategoria = e.target.value; setGastos(n); }}>
                  <option>Salarios / Jornales</option>
                  <option>Subsidio</option>
                  <option>Pasada / Peajes / Parqueadero</option>
                  <option>Coomerca / Administración Plaza</option>
                  <option>Servicios Públicos / Bombillo</option>
                  <option>Costales y Empaques</option>
                  <option>Cargue y Descargue Operativo</option>
                  <option>Flete Operativo</option>
                  <option>Cafetería y Alimentación</option>
                  <option>Otros Gastos Operativos</option>
                </select>
                <input type="number" placeholder={modoMiles ? 'Miles' : 'Valor'} value={g.monto} onChange={(e) => { const n = [...gastos]; n[i].monto = e.target.value; setGastos(n); }} />
                <select value={g.medio} onChange={(e) => { const n = [...gastos]; n[i].medio = e.target.value as 'EFECTIVO' | 'TRANSFERENCIA'; setGastos(n); }}>
                  <option value="EFECTIVO">Efectivo</option>
                  <option value="TRANSFERENCIA">Transf</option>
                </select>
              </div>
            ))}
            <div className="flex justify-between">
              <button onClick={() => setGastos([...gastos, { descripcion: '', subcategoria: 'Otros Gastos Operativos', monto: '', medio: 'EFECTIVO' }])} className="text-xs px-2.5 py-1 bg-slate-100 rounded font-bold">+ Otro Gasto</button>
              <button onClick={guardarLote} className="px-5 py-2 bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold rounded text-sm">
                Guardar Planilla de Tesorería
              </button>
            </div>
          </div>
        </div>
      )}

      {tab === 'cruces' && (
        <div className="bg-white p-4 rounded-lg border border-slate-200 space-y-3">
          <h2 className="font-bold text-sm text-indigo-900">Cruce / Compensación de Cuentas (CxC vs CxP sin Caja)</h2>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <select value={cruceTerceroId} onChange={(e) => setCruceTerceroId(e.target.value)}>
              <option value="">-- Tercero con CxC y CxP --</option>
              {terceros
                .filter((t) => Number(t.saldoPorCobrar) > 0 && Number(t.saldoPorPagar) > 0)
                .map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.nombre} (CxC: {formatCOP(t.saldoPorCobrar)} | CxP: {formatCOP(t.saldoPorPagar)})
                  </option>
                ))}
            </select>
            <input type="number" placeholder={modoMiles ? 'Monto a cruzar (Miles)' : 'Monto a cruzar'} value={cruceMonto} onChange={(e) => setCruceMonto(e.target.value)} />
            <button onClick={ejecutarCruce} className="px-4 py-1.5 bg-indigo-600 text-white font-bold rounded text-sm">Ejecutar Cruce (CR)</button>
          </div>
        </div>
      )}

      {tab === 'prestamos' && (
        <div className="space-y-4">
          <div className="bg-white p-4 rounded-lg border border-slate-200 space-y-3">
            <h2 className="font-bold text-sm text-slate-800">Registrar Préstamo (Por Cobrar o Por Pagar)</h2>
            <div className="grid grid-cols-1 sm:grid-cols-5 gap-2 items-center">
              <select value={prTipo} onChange={(e) => setPrTipo(e.target.value as 'POR_COBRAR' | 'POR_PAGAR')}>
                <option value="POR_COBRAR">Por Cobrar (Externo/Vale)</option>
                <option value="POR_PAGAR">Por Pagar (Al Puesto)</option>
              </select>
              <select value={prTerceroId} onChange={(e) => setPrTerceroId(e.target.value)}>
                <option value="">-- Tercero --</option>
                {terceros.map((t) => <option key={t.id} value={t.id}>{t.codigo} - {t.nombre}</option>)}
              </select>
              <input type="number" placeholder={modoMiles ? 'Capital (Miles)' : 'Capital'} value={prMonto} onChange={(e) => setPrMonto(e.target.value)} />
              <select value={prMedio} onChange={(e) => setPrMedio(e.target.value as 'EFECTIVO' | 'TRANSFERENCIA')}>
                <option value="EFECTIVO">Efectivo</option>
                <option value="TRANSFERENCIA">Transf</option>
              </select>
              <label className="flex items-center gap-1.5 text-xs">
                <input type="checkbox" checked={prEnCaja} onChange={(e) => setPrEnCaja(e.target.checked)} /> Mueve Caja
              </label>
            </div>
            <button onClick={crearPrestamo} className="px-4 py-1.5 bg-amber-500 text-slate-950 font-bold rounded text-sm">Guardar Préstamo</button>
          </div>

          <div className="bg-white rounded-lg border border-slate-200 overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-100 text-xs uppercase text-slate-600">
                <tr>
                  <th className="p-2.5">Consecutivo</th>
                  <th className="p-2.5">Tipo</th>
                  <th className="p-2.5">Tercero</th>
                  <th className="p-2.5 text-right">Principal</th>
                  <th className="p-2.5 text-right">Saldo Capital</th>
                  <th className="p-2.5">Acción</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {prestamos.map((p) => (
                  <tr key={p.id}>
                    <td className="p-2.5 font-mono font-bold">{p.consecutivo}</td>
                    <td className="p-2.5 text-xs">{p.tipo}</td>
                    <td className="p-2.5">{p.tercero.nombre}</td>
                    <td className="p-2.5 text-right font-mono">{formatCOP(p.montoPrincipal)}</td>
                    <td className="p-2.5 text-right font-mono font-bold">{formatCOP(p.saldoCapital)}</td>
                    <td className="p-2.5">
                      {Number(p.saldoCapital) > 0 && (
                        <button onClick={() => abonarPrestamo(p)} className="text-xs px-2.5 py-1 bg-emerald-600 text-white rounded">
                          Registrar Abono
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'historial' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="bg-white rounded-lg border border-slate-200 overflow-x-auto">
            <div className="p-3 font-bold text-sm border-b">Recibos de Caja (RC)</div>
            <table className="w-full text-xs text-left">
              <tbody className="divide-y">
                {abonosHist.map((a) => (
                  <tr key={a.id}>
                    <td className="p-2 font-mono font-bold">{a.consecutivo}</td>
                    <td className="p-2">{a.terceroCliente.nombre}</td>
                    <td className="p-2 text-right font-mono">{formatCOP(a.montoRecibido)}</td>
                    <td className="p-2">
                      <button onClick={() => openPdfInTab(`/pdf/abono/${a.id}`)} className="px-2 py-0.5 bg-slate-800 text-white rounded">PDF</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="bg-white rounded-lg border border-slate-200 overflow-x-auto">
            <div className="p-3 font-bold text-sm border-b">Comprobantes de Egreso (CE)</div>
            <table className="w-full text-xs text-left">
              <tbody className="divide-y">
                {pagosHist.map((p) => (
                  <tr key={p.id}>
                    <td className="p-2 font-mono font-bold">{p.consecutivo}</td>
                    <td className="p-2">{p.tercero.nombre}</td>
                    <td className="p-2 text-right font-mono">{formatCOP(p.montoPagado)}</td>
                    <td className="p-2">
                      <button onClick={() => openPdfInTab(`/pdf/pago/${p.id}`)} className="px-2 py-0.5 bg-slate-800 text-white rounded">PDF</button>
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

import { useEffect, useState } from 'react';
import { apiFetch, formatCOP } from '../api/client';

interface BalanceResp {
  rango: { fechaInicial: string; fechaFinal: string };
  balance: {
    inventarioInicialValor: string;
    inventarioFinalValor: string;
    ventasBrutas: string;
    devolucionesValor: string;
    ventasNetas: string;
    comprasNetas: string;
    costoMercanciaVendida: string;
    utilidadBruta: string;
    gastosNetos: string;
    gastosDesglose: {
      gastosOperativos: string;
      descuentosCedidos: string;
      interesesPagados: string;
      ajustesCajaNetos: string;
      otrosIngresos: string;
      descuentosObtenidos: string;
      interesesCobrados: string;
    };
    utilidadNeta: string;
    cuadreBultos: {
      bultosInicial: string;
      bultosComprados: string;
      bultosReclasifNeto: string;
      mermasRegistradasBultos: string;
      bultosVendidosNetos: string;
      bultosFinal: string;
      diferenciaBultos: string;
      estado: string;
    };
  };
  pyg: {
    inicial: { patrimonioNeto: string };
    final: {
      cxc: string;
      prestamosCobrar: string;
      inventarioValor: string;
      saldoCaja: string;
      cxp: string;
      prestamosPagar: string;
      patrimonioNeto: string;
      detalleCxc: Array<{ terceroId: number; codigo: string; nombre: string; saldo: string }>;
      detalleCxp: Array<{ terceroId: number; codigo: string; nombre: string; saldo: string }>;
    };
    cortesTrasladados: string;
    variacionPatrimonial: string;
    diferenciaContable: string;
    estado: string;
  };
  diagnostico: string[];
}

export function BalancePygPage() {
  const [fechaIni, setFechaIni] = useState('');
  const [fechaFin, setFechaFin] = useState('');
  const [data, setData] = useState<BalanceResp | null>(null);
  const [socios, setSocios] = useState<Array<{ id: number; nombre: string }>>([]);
  const [socioId, setSocioId] = useState('');
  const [err, setErr] = useState('');

  const consultar = () => {
    setErr('');
    const qs = new URLSearchParams();
    if (fechaIni) qs.set('fechaInicial', fechaIni);
    if (fechaFin) qs.set('fechaFinal', fechaFin);
    apiFetch<BalanceResp>(`/balance?${qs.toString()}`)
      .then((res) => {
        setData(res);
        if (!fechaIni) setFechaIni(res.rango.fechaInicial);
        if (!fechaFin) setFechaFin(res.rango.fechaFinal);
      })
      .catch((e) => setErr(e.message));
  };

  useEffect(() => {
    consultar();
    apiFetch<{ items: Array<{ id: number; nombre: string }> }>('/terceros?rol=socio').then((r) => setSocios(r.items));
  }, []);

  const hacerCorte = async () => {
    if (!data || !socioId) return;
    setErr('');
    try {
      await apiFetch('/balance/cortes-ganancias', {
        method: 'POST',
        body: JSON.stringify({
          fechaInicial: data.rango.fechaInicial,
          fechaFinal: data.rango.fechaFinal,
          terceroSocioId: Number(socioId),
          montoTrasladar: Number(data.balance.utilidadNeta),
          utilidadBrutaCalc: Number(data.balance.utilidadBruta),
          gastosCalculados: Number(data.balance.gastosNetos),
          utilidadNetaCalc: Number(data.balance.utilidadNeta),
        }),
      });
      setErr('Corte de Ganancias trasladado a CxP del socio.');
      consultar();
    } catch (e) {
      setErr((e as Error).message);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-xl font-bold text-slate-900">BALANCE (Juego de Inventarios) y PYG Patrimonial</h1>
        <div className="flex gap-2 items-center">
          <input type="date" value={fechaIni} onChange={(e) => setFechaIni(e.target.value)} />
          <span>a</span>
          <input type="date" value={fechaFin} onChange={(e) => setFechaFin(e.target.value)} />
          <button onClick={consultar} className="px-3 py-1.5 bg-amber-500 text-slate-950 font-bold rounded text-xs">
            Calcular Corte
          </button>
        </div>
      </div>

      {err && <div className="p-2.5 bg-amber-50 border border-amber-300 rounded text-sm">{err}</div>}

      {data && data.diagnostico.length > 0 && (
        <div className="p-3 bg-rose-50 border border-rose-300 rounded text-sm text-rose-900 space-y-1">
          <div className="font-bold">Diagnóstico de Cuadre:</div>
          {data.diagnostico.map((d, idx) => (
            <div key={idx}>• {d}</div>
          ))}
        </div>
      )}

      {data && (
        <>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="bg-white p-5 rounded-lg border border-slate-200 space-y-3">
              <div className="flex justify-between items-center border-b pb-2">
                <h2 className="font-bold text-slate-800">BALANCE — Juego de Inventarios</h2>
                <span className={`px-2 py-0.5 rounded text-xs font-bold ${data.balance.cuadreBultos.estado === 'CUADRADO' ? 'bg-emerald-100 text-emerald-800' : 'bg-red-100 text-red-800'}`}>
                  Bultos: {data.balance.cuadreBultos.estado} (Dif: {data.balance.cuadreBultos.diferenciaBultos})
                </span>
              </div>
              <div className="space-y-1.5 text-sm">
                <div className="flex justify-between"><span>(+) Ventas Netas:</span><strong className="font-mono">{formatCOP(data.balance.ventasNetas)}</strong></div>
                <div className="flex justify-between"><span>(+) Inventario Final ({data.rango.fechaFinal}):</span><strong className="font-mono">{formatCOP(data.balance.inventarioFinalValor)}</strong></div>
                <div className="flex justify-between"><span>(−) Compras Netas:</span><strong className="font-mono">{formatCOP(data.balance.comprasNetas)}</strong></div>
                <div className="flex justify-between"><span>(−) Inventario Inicial ({data.rango.fechaInicial}):</span><strong className="font-mono">{formatCOP(data.balance.inventarioInicialValor)}</strong></div>
                <div className="flex justify-between pt-2 border-t text-base font-bold text-blue-900">
                  <span>= UTILIDAD BRUTA:</span><span className="font-mono">{formatCOP(data.balance.utilidadBruta)}</span>
                </div>
                <div className="flex justify-between"><span>(−) Gastos Netos:</span><strong className="font-mono">{formatCOP(data.balance.gastosNetos)}</strong></div>
                <div className="text-xs text-slate-500 pl-3">
                  Operativos: {formatCOP(data.balance.gastosDesglose.gastosOperativos)} | Intereses: {formatCOP(data.balance.gastosDesglose.interesesPagados)} | Dctos Cedidos: {formatCOP(data.balance.gastosDesglose.descuentosCedidos)} | Ajustes Caja: {formatCOP(data.balance.gastosDesglose.ajustesCajaNetos)}
                </div>
                <div className="flex justify-between pt-2 border-t text-lg font-bold text-emerald-700">
                  <span>= UTILIDAD NETA:</span><span className="font-mono">{formatCOP(data.balance.utilidadNeta)}</span>
                </div>
                <div className="pt-2 text-xs text-slate-600 bg-slate-50 p-2 rounded">
                  Físico: Ini {data.balance.cuadreBultos.bultosInicial} + Comp {data.balance.cuadreBultos.bultosComprados} − Vend {data.balance.cuadreBultos.bultosVendidosNetos} − Merma Reg. {data.balance.cuadreBultos.mermasRegistradasBultos} = Fin {data.balance.cuadreBultos.bultosFinal} bultos.
                </div>
              </div>
            </div>

            <div className="bg-white p-5 rounded-lg border border-slate-200 space-y-3">
              <div className="flex justify-between items-center border-b pb-2">
                <h2 className="font-bold text-slate-800">PYG — Prueba de Ecuación Patrimonial</h2>
                <span className={`px-2 py-0.5 rounded text-xs font-bold ${data.pyg.estado === 'CUADRADO' ? 'bg-emerald-100 text-emerald-800' : 'bg-red-100 text-red-800'}`}>
                  {data.pyg.estado} (Dif: {formatCOP(data.pyg.diferenciaContable)})
                </span>
              </div>
              <div className="space-y-1.5 text-sm">
                <div className="flex justify-between"><span>(+) Cuentas por Cobrar (CxC):</span><strong className="font-mono">{formatCOP(data.pyg.final.cxc)}</strong></div>
                <div className="flex justify-between"><span>(+) Préstamos por Cobrar:</span><strong className="font-mono">{formatCOP(data.pyg.final.prestamosCobrar)}</strong></div>
                <div className="flex justify-between"><span>(+) Inventario Valorizado:</span><strong className="font-mono">{formatCOP(data.pyg.final.inventarioValor)}</strong></div>
                <div className="flex justify-between"><span>(+) Saldo Total Caja:</span><strong className="font-mono">{formatCOP(data.pyg.final.saldoCaja)}</strong></div>
                <div className="flex justify-between"><span>(−) Cuentas por Pagar (CxP):</span><strong className="font-mono text-rose-700">{formatCOP(data.pyg.final.cxp)}</strong></div>
                <div className="flex justify-between"><span>(−) Préstamos por Pagar:</span><strong className="font-mono text-rose-700">{formatCOP(data.pyg.final.prestamosPagar)}</strong></div>
                <div className="flex justify-between pt-2 border-t text-base font-bold">
                  <span>Δ Patrimonio + Cortes ({formatCOP(data.pyg.cortesTrasladados)}):</span>
                  <span className="font-mono text-indigo-800">{formatCOP(data.pyg.variacionPatrimonial)}</span>
                </div>
              </div>

              {Number(data.balance.utilidadNeta) > 0 && (
                <div className="pt-3 border-t flex gap-2 items-center">
                  <select value={socioId} onChange={(e) => setSocioId(e.target.value)} className="flex-1">
                    <option value="">-- Socio para Corte de Ganancias --</option>
                    {socios.map((s) => <option key={s.id} value={s.id}>{s.nombre}</option>)}
                  </select>
                  <button onClick={hacerCorte} className="px-3 py-1.5 bg-indigo-600 text-white text-xs font-bold rounded">
                    Trasladar Utilidad (CG)
                  </button>
                </div>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="bg-white p-4 rounded-lg border border-slate-200">
              <h3 className="font-bold text-sm mb-2">Detalle CxC al {data.rango.fechaFinal}</h3>
              <div className="max-h-60 overflow-y-auto text-xs divide-y">
                {data.pyg.final.detalleCxc.map((c) => (
                  <div key={c.terceroId} className="py-1.5 flex justify-between">
                    <span>{c.codigo} - {c.nombre}</span>
                    <strong className="font-mono text-blue-800">{formatCOP(c.saldo)}</strong>
                  </div>
                ))}
              </div>
            </div>
            <div className="bg-white p-4 rounded-lg border border-slate-200">
              <h3 className="font-bold text-sm mb-2">Detalle CxP al {data.rango.fechaFinal}</h3>
              <div className="max-h-60 overflow-y-auto text-xs divide-y">
                {data.pyg.final.detalleCxp.map((c) => (
                  <div key={c.terceroId} className="py-1.5 flex justify-between">
                    <span>{c.codigo} - {c.nombre}</span>
                    <strong className="font-mono text-rose-800">{formatCOP(c.saldo)}</strong>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

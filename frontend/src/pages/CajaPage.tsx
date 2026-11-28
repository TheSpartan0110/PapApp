import { useEffect, useState } from 'react';
import { apiFetch, formatCOP, openPdfInTab } from '../api/client';
import { useAuth } from '../context/AuthContext';

interface Jornada {
  id: number;
  fechaOperativa: string;
  estado: string;
  consecutivoCierre: string | null;
  saldoInicialEfectivo: string;
  saldoInicialTransf: string;
  entradasEfectivo: string;
  entradasTransf: string;
  salidasEfectivo: string;
  salidasTransf: string;
  saldoEsperadoEfectivo: string;
  saldoEsperadoTransf: string;
  saldoRealEfectivo: string | null;
  saldoRealTransf: string | null;
  diferenciaEfectivo: string;
  diferenciaTransf: string;
  saldoTotalCaja: string;
}

interface PreviewItem {
  productoId: number;
  codigo: string;
  nombre: string;
  stockBultos: string;
  valorUnitario: string;
}

export function CajaPage() {
  const { fechaOperativa } = useAuth();
  const [jornada, setJornada] = useState<Jornada | null>(null);
  const [movimientos, setMovimientos] = useState<
    Array<{ id: number; tipo: string; medioPago: string; categoria: string; monto: string; descripcion: string | null }>
  >([]);
  const [jornadasHist, setJornadasHist] = useState<Jornada[]>([]);
  const [fotoPreview, setFotoPreview] = useState<PreviewItem[]>([]);
  const [preciosEdit, setPreciosEdit] = useState<Record<number, string>>({});
  const [realEf, setRealEf] = useState('');
  const [realTr, setRealTr] = useState('');
  const [obsCierre, setObsCierre] = useState('');
  const [motivoReabrir, setMotivoReabrir] = useState('');
  const [msg, setMsg] = useState('');

  const load = () => {
    apiFetch<{ jornada: Jornada; movimientos: typeof movimientos }>(`/caja/jornada/${fechaOperativa}`).then((r) => {
      setJornada(r.jornada);
      setMovimientos(r.movimientos);
      setRealEf(r.jornada.saldoRealEfectivo ?? r.jornada.saldoEsperadoEfectivo);
      setRealTr(r.jornada.saldoRealTransf ?? r.jornada.saldoEsperadoTransf);
    });
    apiFetch<{ items: PreviewItem[] }>(`/inventario/fotos/preview?fecha=${fechaOperativa}`).then((r) => {
      setFotoPreview(r.items);
      const map: Record<number, string> = {};
      for (const it of r.items) map[it.productoId] = it.valorUnitario;
      setPreciosEdit(map);
    });
    apiFetch<{ items: Jornada[] }>('/caja/jornadas').then((r) => setJornadasHist(r.items));
  };

  useEffect(() => {
    load();
  }, [fechaOperativa]);

  const cerrar = async () => {
    setMsg('');
    try {
      const preciosFoto = fotoPreview.map((p) => ({
        productoId: p.productoId,
        valorUnitario: Number(preciosEdit[p.productoId] ?? p.valorUnitario),
      }));
      await apiFetch(`/caja/jornada/${fechaOperativa}/cerrar`, {
        method: 'POST',
        body: JSON.stringify({
          saldoRealEfectivo: Number(realEf),
          saldoRealTransf: Number(realTr),
          observacionesCierre: obsCierre || undefined,
          guardarFotoInventario: true,
          preciosFoto,
        }),
      });
      setObsCierre('');
      setMsg('Cierre diario completado: Foto de Inventario guardada + Arqueo Dual + Recálculo en cascada.');
      load();
    } catch (err) {
      setMsg((err as Error).message);
    }
  };

  const reabrir = async () => {
    setMsg('');
    try {
      await apiFetch(`/caja/jornada/${fechaOperativa}/reabrir`, {
        method: 'POST',
        body: JSON.stringify({ motivo: motivoReabrir }),
      });
      setMotivoReabrir('');
      setMsg('Jornada reabierta auditadamente y saldos posteriores recalculados en cascada.');
      load();
    } catch (err) {
      setMsg((err as Error).message);
    }
  };

  const valorFotoTotal = fotoPreview.reduce(
    (acc, it) => acc + Number(it.stockBultos) * Number(preciosEdit[it.productoId] ?? it.valorUnitario),
    0
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap justify-between items-center gap-3">
        <h1 className="text-xl font-bold text-slate-900">Caja Dual y Cierre Integrado ({fechaOperativa})</h1>
        {jornada?.estado === 'CERRADA' && (
          <button onClick={() => openPdfInTab(`/pdf/cierre/${jornada.id}`)} className="px-3 py-1.5 bg-slate-800 text-white text-xs font-bold rounded">
            Imprimir Acta {jornada.consecutivoCierre}
          </button>
        )}
      </div>

      {msg && <div className="p-2.5 bg-amber-50 border border-amber-300 rounded text-sm">{msg}</div>}

      {jornada && (
        <div className="bg-white p-4 rounded-lg border border-slate-200 space-y-4">
          <div className="flex items-center justify-between">
            <span className={`px-2.5 py-1 rounded text-xs font-bold ${jornada.estado === 'CERRADA' ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'}`}>
              Estado: {jornada.estado}
            </span>
            <span className="text-lg font-bold text-slate-900">Saldo Total Caja: {formatCOP(jornada.saldoTotalCaja)}</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
            <div className="p-3 bg-slate-50 rounded border">
              <div className="font-bold text-slate-700 mb-1">Efectivo Físico</div>
              <div>Inicial: {formatCOP(jornada.saldoInicialEfectivo)} | Ent: {formatCOP(jornada.entradasEfectivo)} | Sal: {formatCOP(jornada.salidasEfectivo)}</div>
              <div className="font-bold mt-1">Esperado: {formatCOP(jornada.saldoEsperadoEfectivo)} {jornada.estado === 'CERRADA' && `| Dif: ${formatCOP(jornada.diferenciaEfectivo)}`}</div>
            </div>
            <div className="p-3 bg-slate-50 rounded border">
              <div className="font-bold text-slate-700 mb-1">Transferencias</div>
              <div>Inicial: {formatCOP(jornada.saldoInicialTransf)} | Ent: {formatCOP(jornada.entradasTransf)} | Sal: {formatCOP(jornada.salidasTransf)}</div>
              <div className="font-bold mt-1">Esperado: {formatCOP(jornada.saldoEsperadoTransf)} {jornada.estado === 'CERRADA' && `| Dif: ${formatCOP(jornada.diferenciaTransf)}`}</div>
            </div>
          </div>

          {jornada.estado !== 'CERRADA' ? (
            <div className="space-y-4 pt-3 border-t">
              {/* Paso 1: Vista previa editable FotoInventario */}
              <div className="bg-slate-50 p-3 rounded border space-y-2">
                <div className="flex justify-between items-center text-xs font-bold text-slate-700">
                  <span>Paso 1 — Confirmar / Ajustar Precios de Foto de Inventario ({fechaOperativa})</span>
                  <span>Total Valorizado: {formatCOP(valorFotoTotal)}</span>
                </div>
                {fotoPreview.length > 0 ? (
                  <div className="max-h-48 overflow-y-auto">
                    <table className="w-full text-xs">
                      <thead>
                        <tr className="text-left text-slate-500">
                          <th className="p-1">Referencia</th>
                          <th className="p-1 text-right">Bultos</th>
                          <th className="p-1 w-32 text-right">Valor/Bulto</th>
                          <th className="p-1 text-right">Subtotal</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y">
                        {fotoPreview.map((it) => (
                          <tr key={it.productoId}>
                            <td className="p-1">{it.codigo} - {it.nombre}</td>
                            <td className="p-1 text-right font-mono">{it.stockBultos}</td>
                            <td className="p-1">
                              <input
                                type="number"
                                value={preciosEdit[it.productoId] ?? it.valorUnitario}
                                onChange={(e) => setPreciosEdit({ ...preciosEdit, [it.productoId]: e.target.value })}
                                className="w-full text-right py-0.5"
                              />
                            </td>
                            <td className="p-1 text-right font-mono font-bold">
                              {formatCOP(Number(it.stockBultos) * Number(preciosEdit[it.productoId] ?? it.valorUnitario))}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <div className="text-xs text-slate-500">Sin existencias positivas en esta fecha.</div>
                )}
              </div>

              {/* Paso 2: Arqueo Dual */}
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 items-end">
                <div>
                  <label className="block text-xs text-slate-600 mb-1">Paso 2 — Saldo Real Efectivo</label>
                  <input type="number" value={realEf} onChange={(e) => setRealEf(e.target.value)} className="w-full" />
                </div>
                <div>
                  <label className="block text-xs text-slate-600 mb-1">Saldo Real Transferencias</label>
                  <input type="number" value={realTr} onChange={(e) => setRealTr(e.target.value)} className="w-full" />
                </div>
                <div>
                  <label className="block text-xs text-slate-600 mb-1">Observaciones (oblig. si hay dif.)</label>
                  <input value={obsCierre} onChange={(e) => setObsCierre(e.target.value)} className="w-full" />
                </div>
                <button onClick={cerrar} className="py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded text-sm">
                  Cerrar Día + Foto Inv.
                </button>
              </div>
            </div>
          ) : (
            <div className="flex flex-wrap gap-2 items-center pt-2 border-t">
              <input
                placeholder="Motivo obligatorio para reabrir este día y recalcular en cascada..."
                value={motivoReabrir}
                onChange={(e) => setMotivoReabrir(e.target.value)}
                className="flex-1"
              />
              <button onClick={reabrir} className="px-4 py-1.5 bg-rose-600 hover:bg-rose-700 text-white font-bold rounded text-sm">
                Reabrir Día Cerrado
              </button>
            </div>
          )}
        </div>
      )}

      {/* Movimientos del día */}
      <div className="bg-white rounded-lg border border-slate-200 overflow-x-auto">
        <div className="p-3 font-bold text-sm border-b">Movimientos de Caja del {fechaOperativa}</div>
        <table className="w-full text-xs text-left">
          <thead className="bg-slate-100 uppercase text-slate-600">
            <tr>
              <th className="p-2">Tipo</th>
              <th className="p-2">Medio</th>
              <th className="p-2">Categoría</th>
              <th className="p-2">Descripción</th>
              <th className="p-2 text-right">Monto</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {movimientos.map((m) => (
              <tr key={m.id}>
                <td className={`p-2 font-bold ${m.tipo === 'INGRESO' ? 'text-emerald-700' : 'text-rose-700'}`}>{m.tipo}</td>
                <td className="p-2">{m.medioPago}</td>
                <td className="p-2">{m.categoria}</td>
                <td className="p-2">{m.descripcion}</td>
                <td className="p-2 text-right font-mono font-bold">{formatCOP(m.monto)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Libro diario de arrastre */}
      <div className="bg-white rounded-lg border border-slate-200 overflow-x-auto">
        <div className="p-3 font-bold text-sm border-b">Libro Diario de Jornadas (Arrastre Histórico)</div>
        <table className="w-full text-sm text-left">
          <thead className="bg-slate-100 text-xs uppercase text-slate-600">
            <tr>
              <th className="p-2.5">Fecha</th>
              <th className="p-2.5">Estado</th>
              <th className="p-2.5 text-right">Saldo Inicial</th>
              <th className="p-2.5 text-right">Efectivo</th>
              <th className="p-2.5 text-right">Transferencias</th>
              <th className="p-2.5 text-right">Saldo Total</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {jornadasHist.map((j) => (
              <tr key={j.id}>
                <td className="p-2.5 font-mono font-bold">{j.fechaOperativa.slice(0, 10)}</td>
                <td className="p-2.5 text-xs">{j.estado}</td>
                <td className="p-2.5 text-right font-mono">{formatCOP(Number(j.saldoInicialEfectivo) + Number(j.saldoInicialTransf))}</td>
                <td className="p-2.5 text-right font-mono">{formatCOP(j.saldoRealEfectivo ?? j.saldoEsperadoEfectivo)}</td>
                <td className="p-2.5 text-right font-mono">{formatCOP(j.saldoRealTransf ?? j.saldoEsperadoTransf)}</td>
                <td className="p-2.5 text-right font-mono font-bold">{formatCOP(j.saldoTotalCaja)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

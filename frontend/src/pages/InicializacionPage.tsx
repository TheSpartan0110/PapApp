import React, { useEffect, useState } from 'react';
import { apiFetch, downloadFile, formatCOP, todayBogotaISO } from '../api/client';

export function InicializacionPage() {
  const [estado, setEstado] = useState<{
    inicializado: boolean;
    lotes: Array<{ id: number; patrimonioInicialSellado: string; createdAt: string }>;
  } | null>(null);
  const [fechaCorte, setFechaCorte] = useState(todayBogotaISO());
  const [cajaEf, setCajaEf] = useState('0');
  const [cajaTr, setCajaTr] = useState('0');
  const [parsed, setParsed] = useState<Record<string, unknown[]> | null>(null);
  const [dryRun, setDryRun] = useState<{
    valido: boolean;
    errores: string[];
    resumen: { patrimonioEstimado: string; inventarioValor: string; cxcTotal: string; cxpTotal: string; cajaTotal: string };
  } | null>(null);
  const [msg, setMsg] = useState('');

  const load = () => apiFetch<typeof estado>('/inicializacion/estado').then(setEstado);
  useEffect(() => {
    load();
  }, []);

  const buildPayload = () => ({
    fechaCorteInicial: fechaCorte,
    origen: parsed ? 'EXCEL' : 'MANUAL',
    cajaEfectivoInicial: Number(cajaEf || 0),
    cajaTransfInicial: Number(cajaTr || 0),
    ...(parsed ?? {}),
  });

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const fd = new FormData();
    fd.append('file', file);
    try {
      const res = await apiFetch<Record<string, unknown[]>>('/inicializacion/parsear-excel', {
        method: 'POST',
        body: fd,
      });
      setParsed(res);
      setDryRun(null);
      setMsg('Excel leído correctamente. Pulsa "Validar Antes de Sellar" para revisar el Patrimonio Base.');
    } catch (err) {
      setMsg((err as Error).message);
    }
  };

  const validar = async () => {
    setMsg('');
    try {
      const res = await apiFetch<typeof dryRun>('/inicializacion/validar', {
        method: 'POST',
        body: JSON.stringify(buildPayload()),
      });
      setDryRun(res);
    } catch (err) {
      setMsg((err as Error).message);
    }
  };

  const ejecutar = async () => {
    setMsg('');
    try {
      const res = await apiFetch<{ lote: { patrimonioInicialSellado: string } }>('/inicializacion/ejecutar', {
        method: 'POST',
        body: JSON.stringify(buildPayload()),
      });
      setMsg(`¡Negocio inicializado! Patrimonio Base Sellado: ${formatCOP(res.lote.patrimonioInicialSellado)}`);
      load();
    } catch (err) {
      setMsg((err as Error).message);
    }
  };

  return (
    <div className="space-y-6">
      <h1 className="text-xl font-bold text-slate-900">Inicializar Negocio (Arranque en Cero o Excel)</h1>
      {msg && <div className="p-3 bg-amber-50 border border-amber-300 rounded text-sm">{msg}</div>}

      {estado?.inicializado ? (
        <div className="p-4 bg-emerald-50 border border-emerald-300 rounded-lg">
          <div className="font-bold text-emerald-900">El negocio ya fue inicializado.</div>
          {estado.lotes.map((l) => (
            <div key={l.id} className="text-sm text-emerald-800 mt-1">
              Lote #{l.id} — Patrimonio Base Sellado: <strong>{formatCOP(l.patrimonioInicialSellado)}</strong>
            </div>
          ))}
        </div>
      ) : (
        <div className="bg-white p-5 rounded-lg border border-slate-200 space-y-5">
          <div className="flex flex-wrap gap-3 items-center justify-between border-b pb-4">
            <div>
              <h2 className="font-bold text-slate-800">1. Plantilla Excel Multi-Empresa (Opcional)</h2>
              <p className="text-xs text-slate-500">
                Incluye hojas: Terceros, Productos, Inventario_Inicial, CxC_Iniciales, CxP_Iniciales y Prestamos_Iniciales.
              </p>
            </div>
            <div className="flex gap-2">
              <button onClick={() => downloadFile('/inicializacion/plantilla-excel', 'PapApp_Plantilla_Inicializacion.xlsx')} className="px-3 py-1.5 bg-slate-800 text-white text-xs font-bold rounded">
                Descargar Plantilla .xlsx
              </button>
              <label className="px-3 py-1.5 bg-amber-500 text-slate-950 text-xs font-bold rounded cursor-pointer">
                Cargar Excel
                <input type="file" accept=".xlsx" className="hidden" onChange={handleUpload} />
              </label>
            </div>
          </div>

          {parsed && (
            <div className="grid grid-cols-2 sm:grid-cols-6 gap-2 text-xs bg-slate-50 p-3 rounded">
              <div>Terceros: <strong>{parsed.terceros?.length ?? 0}</strong></div>
              <div>Productos: <strong>{parsed.productos?.length ?? 0}</strong></div>
              <div>Inventario: <strong>{parsed.inventarioInicial?.length ?? 0}</strong></div>
              <div>CxC: <strong>{parsed.cxcIniciales?.length ?? 0}</strong></div>
              <div>CxP: <strong>{parsed.cxpIniciales?.length ?? 0}</strong></div>
              <div>Préstamos: <strong>{parsed.prestamosIniciales?.length ?? 0}</strong></div>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Fecha Corte Inicial</label>
              <input type="date" value={fechaCorte} onChange={(e) => setFechaCorte(e.target.value)} className="w-full" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Saldo Inicial Efectivo</label>
              <input type="number" value={cajaEf} onChange={(e) => setCajaEf(e.target.value)} className="w-full" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Saldo Inicial Transferencias</label>
              <input type="number" value={cajaTr} onChange={(e) => setCajaTr(e.target.value)} className="w-full" />
            </div>
          </div>

          {dryRun && (
            <div className={`p-3 rounded border text-sm ${dryRun.valido ? 'bg-emerald-50 border-emerald-300' : 'bg-rose-50 border-rose-300'}`}>
              <div className="font-bold">
                {dryRun.valido ? 'Validación exitosa ✓' : 'Se encontraron errores antes de importar:'}
              </div>
              {dryRun.errores.map((e, i) => <div key={i} className="text-xs text-rose-800">• {e}</div>)}
              <div className="text-xs mt-2">
                Inv: {formatCOP(dryRun.resumen.inventarioValor)} | CxC: {formatCOP(dryRun.resumen.cxcTotal)} | CxP: {formatCOP(dryRun.resumen.cxpTotal)} | Caja: {formatCOP(dryRun.resumen.cajaTotal)} → <strong>Patrimonio Base Estimado: {formatCOP(dryRun.resumen.patrimonioEstimado)}</strong>
              </div>
            </div>
          )}

          <div className="flex gap-3">
            <button onClick={validar} className="px-4 py-2 bg-slate-800 hover:bg-slate-900 text-white font-bold rounded-md text-sm">
              Validar Antes de Sellar (Dry-Run)
            </button>
            <button onClick={ejecutar} className="px-5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-md text-sm">
              Sellar Patrimonio Inicial y Comenzar
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

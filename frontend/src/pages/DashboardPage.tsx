import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { apiFetch, formatCOP } from '../api/client';
import { useAuth } from '../context/AuthContext';

export function DashboardPage() {
  const { fechaOperativa } = useAuth();
  const [inicializado, setInicializado] = useState(true);
  const [stockTotal, setStockTotal] = useState('0');
  const [valorInv, setValorInv] = useState(0);
  const [saldoCaja, setSaldoCaja] = useState('0');

  useEffect(() => {
    apiFetch<{ inicializado: boolean }>('/inicializacion/estado')
      .then((r) => setInicializado(r.inicializado))
      .catch(() => {});

    apiFetch<{ items: Array<{ stockBultos: string; valorUnitarioVigente: string }> }>('/productos')
      .then((r) => {
        let b = 0;
        let v = 0;
        for (const p of r.items) {
          const sb = Number(p.stockBultos);
          b += sb;
          v += sb * Number(p.valorUnitarioVigente);
        }
        setStockTotal(b.toFixed(2));
        setValorInv(v);
      })
      .catch(() => {});

    apiFetch<{ jornada: { saldoTotalCaja: string } }>(`/caja/jornada/${fechaOperativa}`)
      .then((r) => setSaldoCaja(r.jornada.saldoTotalCaja))
      .catch(() => {});
  }, [fechaOperativa]);

  return (
    <div className="space-y-6">
      {!inicializado && (
        <div className="p-4 bg-amber-50 border border-amber-300 rounded-lg flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-bold text-amber-900">Negocio pendiente de inicialización</h2>
            <p className="text-sm text-amber-800">
              Carga tus terceros, inventario y saldos iniciales (manual o desde Excel) para cuadrar el Patrimonio Base.
            </p>
          </div>
          <Link
            to="/inicializacion"
            className="px-4 py-2 bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold rounded-md text-sm"
          >
            Ir a Inicializar Negocio
          </Link>
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white p-4 rounded-lg border border-slate-200 shadow-sm">
          <div className="text-xs text-slate-500 font-semibold uppercase">Existencias Totales</div>
          <div className="text-2xl font-bold text-slate-900 mt-1">{stockTotal} Bultos</div>
          <div className="text-xs text-slate-500 mt-1">Valorizado ref.: {formatCOP(valorInv)}</div>
        </div>

        <div className="bg-white p-4 rounded-lg border border-slate-200 shadow-sm">
          <div className="text-xs text-slate-500 font-semibold uppercase">Saldo Caja ({fechaOperativa})</div>
          <div className="text-2xl font-bold text-emerald-700 mt-1">{formatCOP(saldoCaja)}</div>
          <div className="text-xs text-slate-500 mt-1">Efectivo + Transferencias</div>
        </div>

        <div className="bg-white p-4 rounded-lg border border-slate-200 shadow-sm flex flex-col justify-between">
          <div className="text-xs text-slate-500 font-semibold uppercase">Accesos Rápidos</div>
          <div className="grid grid-cols-2 gap-2 mt-2">
            <Link to="/ventas" className="text-center py-1.5 bg-amber-500 text-slate-950 font-bold rounded text-xs">
              + Cuaderno Ventas
            </Link>
            <Link to="/viajes" className="text-center py-1.5 bg-slate-800 text-white font-bold rounded text-xs">
              + Liquidar Viaje
            </Link>
            <Link to="/tesoreria" className="text-center py-1.5 bg-emerald-600 text-white font-bold rounded text-xs">
              Tesorería / FIFO
            </Link>
            <Link to="/balance" className="text-center py-1.5 bg-indigo-600 text-white font-bold rounded text-xs">
              Balance / PYG
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}

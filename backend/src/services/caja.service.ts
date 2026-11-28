import type {
  CategoriaMovimientoCaja,
  MedioPago,
  Prisma,
  TipoMovimientoCaja,
} from '@prisma/client';
import { AppError } from '../plugins/errorHandler.js';
import { D, roundMoney } from '../utils/decimal.js';
import { parseFechaOperativa } from '../utils/fecha.js';
import { registrarAuditoria } from '../modules/auditoria/auditoria.service.js';

const CATEGORIAS_AJUSTE_CIERRE: CategoriaMovimientoCaja[] = [
  'AJUSTE_SOBRANTE',
  'AJUSTE_FALTANTE',
];

export type ModoCajaCerrada = 'BLOQUEAR' | 'REABRIR_FECHA' | 'REVERSION_ACTUAL';

export async function obtenerOAbrirJornada(
  tx: Prisma.TransactionClient,
  fechaOperativa: Date,
  usuarioId: number
) {
  const existente = await tx.jornadaCaja.findUnique({
    where: { fechaOperativa },
  });

  if (existente) {
    if (existente.estado === 'CERRADA') {
      throw new AppError(
        `La jornada de caja del ${fechaOperativa.toISOString().slice(0, 10)} está CERRADA. Reábrala con motivo auditado para registrar o modificar movimientos.`,
        409,
        'JORNADA_CERRADA'
      );
    }
    return existente;
  }

  const anterior = await tx.jornadaCaja.findFirst({
    where: { fechaOperativa: { lt: fechaOperativa } },
    orderBy: { fechaOperativa: 'desc' },
  });

  const siEf = anterior
    ? D(anterior.saldoRealEfectivo ?? anterior.saldoEsperadoEfectivo)
    : D(0);
  const siTr = anterior
    ? D(anterior.saldoRealTransf ?? anterior.saldoEsperadoTransf)
    : D(0);
  const total = roundMoney(siEf.plus(siTr));

  return tx.jornadaCaja.create({
    data: {
      fechaOperativa,
      estado: 'ABIERTA',
      saldoInicialEfectivo: siEf.toFixed(2),
      saldoInicialTransf: siTr.toFixed(2),
      saldoEsperadoEfectivo: siEf.toFixed(2),
      saldoEsperadoTransf: siTr.toFixed(2),
      saldoTotalCaja: total.toFixed(2),
      usuarioId,
    },
  });
}

async function sincronizarAjusteCierre(
  tx: Prisma.TransactionClient,
  jornadaId: number,
  fechaOperativa: Date,
  medioPago: MedioPago,
  diferencia: ReturnType<typeof D>,
  usuarioId: number,
  observaciones: string | null
) {
  await tx.movimientoCaja.updateMany({
    where: {
      jornadaCajaId: jornadaId,
      medioPago,
      categoria: { in: CATEGORIAS_AJUSTE_CIERRE },
      estado: 'ACTIVO',
    },
    data: { estado: 'ANULADO' },
  });

  if (!diferencia.eq(0)) {
    await tx.movimientoCaja.create({
      data: {
        fechaOperativa,
        jornadaCajaId: jornadaId,
        tipo: diferencia.gt(0) ? 'INGRESO' : 'EGRESO',
        medioPago,
        categoria: diferencia.gt(0) ? 'AJUSTE_SOBRANTE' : 'AJUSTE_FALTANTE',
        monto: diferencia.abs().toFixed(2),
        descripcion: `Ajuste automático cierre ${medioPago}: ${observaciones ?? 'Recálculo en cascada'}`,
        usuarioId,
      },
    });
  }
}

/**
 * Recalcula cronológicamente los saldos iniciales, esperados, diferencias y ajustes
 * de todas las jornadas desde `desdeFecha` en adelante.
 *
 * Separación crítica:
 * - `entradas*` y `salidas*` acumulan únicamente movimientos operativos (excluyendo AJUSTE_SOBRANTE/FALTANTE).
 * - `saldoEsperado = saldoInicial + entradasOperativas - salidasOperativas`.
 * - En jornadas CERRADAS, `saldoReal` (arqueo físico declarado) manda y `diferencia = saldoReal - saldoEsperado`.
 *   El movimiento AJUSTE_SOBRANTE/FALTANTE se sincroniza automáticamente para que BALANCE y PYG cuadren al $0.00.
 */
export async function recalcularCascadaCaja(
  tx: Prisma.TransactionClient,
  desdeFecha?: Date
) {
  const jornadas = await tx.jornadaCaja.findMany({
    orderBy: { fechaOperativa: 'asc' },
  });

  let prevEf = D(0);
  let prevTr = D(0);

  for (let idx = 0; idx < jornadas.length; idx++) {
    const j = jornadas[idx];
    const esCorteInicialPuro = idx === 0 && j.observacionesCierre?.includes('Corte inicial');
    const debeRecalcular = !desdeFecha || j.fechaOperativa >= desdeFecha;

    if (!debeRecalcular || esCorteInicialPuro) {
      prevEf = D(j.saldoRealEfectivo ?? j.saldoEsperadoEfectivo);
      prevTr = D(j.saldoRealTransf ?? j.saldoEsperadoTransf);
      continue;
    }

    const movsOperativos = await tx.movimientoCaja.findMany({
      where: {
        jornadaCajaId: j.id,
        estado: 'ACTIVO',
        categoria: { notIn: CATEGORIAS_AJUSTE_CIERRE },
      },
    });

    let entEf = D(0);
    let entTr = D(0);
    let salEf = D(0);
    let salTr = D(0);

    for (const m of movsOperativos) {
      const monto = D(m.monto);
      if (m.tipo === 'INGRESO') {
        if (m.medioPago === 'EFECTIVO') entEf = entEf.plus(monto);
        else entTr = entTr.plus(monto);
      } else {
        if (m.medioPago === 'EFECTIVO') salEf = salEf.plus(monto);
        else salTr = salTr.plus(monto);
      }
    }

    const espEf = roundMoney(prevEf.plus(entEf).minus(salEf));
    const espTr = roundMoney(prevTr.plus(entTr).minus(salTr));

    let difEf = D(0);
    let difTr = D(0);
    let cierreEf = espEf;
    let cierreTr = espTr;

    if (j.estado === 'CERRADA' && j.saldoRealEfectivo !== null && j.saldoRealTransf !== null) {
      cierreEf = roundMoney(j.saldoRealEfectivo);
      cierreTr = roundMoney(j.saldoRealTransf);
      difEf = roundMoney(cierreEf.minus(espEf));
      difTr = roundMoney(cierreTr.minus(espTr));

      await sincronizarAjusteCierre(
        tx,
        j.id,
        j.fechaOperativa,
        'EFECTIVO',
        difEf,
        j.usuarioId,
        j.observacionesCierre
      );
      await sincronizarAjusteCierre(
        tx,
        j.id,
        j.fechaOperativa,
        'TRANSFERENCIA',
        difTr,
        j.usuarioId,
        j.observacionesCierre
      );
    }

    const total = roundMoney(cierreEf.plus(cierreTr));

    await tx.jornadaCaja.update({
      where: { id: j.id },
      data: {
        saldoInicialEfectivo: prevEf.toFixed(2),
        saldoInicialTransf: prevTr.toFixed(2),
        entradasEfectivo: entEf.toFixed(2),
        entradasTransf: entTr.toFixed(2),
        salidasEfectivo: salEf.toFixed(2),
        salidasTransf: salTr.toFixed(2),
        saldoEsperadoEfectivo: espEf.toFixed(2),
        saldoEsperadoTransf: espTr.toFixed(2),
        diferenciaEfectivo: difEf.toFixed(2),
        diferenciaTransf: difTr.toFixed(2),
        saldoTotalCaja: total.toFixed(2),
      },
    });

    prevEf = cierreEf;
    prevTr = cierreTr;
  }
}

export interface RegistrarMovimientoCajaInput {
  fechaOperativa: Date;
  tipo: TipoMovimientoCaja;
  medioPago: MedioPago;
  categoria: CategoriaMovimientoCaja;
  subcategoria?: string | null;
  terceroId?: number | null;
  monto: string | number;
  descripcion?: string | null;
  referencia?: string | null;
  entidadOrigen?: string | null;
  entidadOrigenId?: number | null;
  usuarioId: number;
}

export async function registrarMovimientoCaja(
  tx: Prisma.TransactionClient,
  input: RegistrarMovimientoCajaInput
) {
  const monto = roundMoney(input.monto);
  if (monto.lte(0)) return null;

  const jornada = await obtenerOAbrirJornada(tx, input.fechaOperativa, input.usuarioId);
  const mov = await tx.movimientoCaja.create({
    data: {
      fechaOperativa: input.fechaOperativa,
      jornadaCajaId: jornada.id,
      tipo: input.tipo,
      medioPago: input.medioPago,
      categoria: input.categoria,
      subcategoria: input.subcategoria ?? null,
      terceroId: input.terceroId ?? null,
      monto: monto.toFixed(2),
      descripcion: input.descripcion ?? null,
      referencia: input.referencia ?? null,
      entidadOrigen: input.entidadOrigen ?? null,
      entidadOrigenId: input.entidadOrigenId ?? null,
      usuarioId: input.usuarioId,
    },
  });

  await recalcularCascadaCaja(tx, input.fechaOperativa);
  return mov;
}

/**
 * Resuelve la reversión monetaria de una entidad anulada respetando la regla 16.2(4):
 * - Si la jornada origen está ABIERTA/REABIERTA -> anula los movimientos originales y recalcula cascada.
 * - Si está CERRADA:
 *   - 'BLOQUEAR' -> lanza 409 JORNADA_CERRADA
 *   - 'REABRIR_FECHA' -> reabre auditadamente la jornada origen, anula originales y recalcula cascada
 *   - 'REVERSION_ACTUAL' -> deja intacta la jornada cerrada y genera movimiento compensatorio en `fechaReversion`
 */
export async function revertirMovimientosCajaDeDocumento(
  tx: Prisma.TransactionClient,
  params: {
    entidadOrigen: string;
    entidadOrigenId: number;
    fechaDocumento: Date;
    modoCajaCerrada: ModoCajaCerrada;
    fechaReversion?: Date;
    motivo: string;
    usuarioId: number;
    ipOrigen: string;
  }
): Promise<{ fechaEfectivaKardex: Date }> {
  const movs = await tx.movimientoCaja.findMany({
    where: {
      entidadOrigen: params.entidadOrigen,
      entidadOrigenId: params.entidadOrigenId,
      estado: 'ACTIVO',
    },
    include: { jornadaCaja: true },
  });

  if (movs.length === 0) {
    return { fechaEfectivaKardex: params.fechaDocumento };
  }

  const algunaCerrada = movs.some((m) => m.jornadaCaja.estado === 'CERRADA');

  if (!algunaCerrada) {
    await tx.movimientoCaja.updateMany({
      where: { id: { in: movs.map((m) => m.id) } },
      data: { estado: 'ANULADO' },
    });
    await recalcularCascadaCaja(tx, params.fechaDocumento);
    return { fechaEfectivaKardex: params.fechaDocumento };
  }

  if (params.modoCajaCerrada === 'BLOQUEAR') {
    throw new AppError(
      `La operación pertenece a una jornada CERRADA (${params.fechaDocumento.toISOString().slice(0, 10)}). Indique modoCajaCerrada="REABRIR_FECHA" o "REVERSION_ACTUAL".`,
      409,
      'JORNADA_CERRADA_ANULACION'
    );
  }

  if (params.modoCajaCerrada === 'REABRIR_FECHA') {
    const jornadaIds = Array.from(new Set(movs.map((m) => m.jornadaCajaId)));
    for (const jId of jornadaIds) {
      await tx.movimientoCaja.updateMany({
        where: { jornadaCajaId: jId, categoria: { in: CATEGORIAS_AJUSTE_CIERRE }, estado: 'ACTIVO' },
        data: { estado: 'ANULADO' },
      });
      await tx.jornadaCaja.update({
        where: { id: jId },
        data: {
          estado: 'REABIERTA',
          motivoReapertura: `Reapertura automática por anulación: ${params.motivo}`,
          saldoRealEfectivo: null,
          saldoRealTransf: null,
          diferenciaEfectivo: '0.00',
          diferenciaTransf: '0.00',
        },
      });
      await registrarAuditoria(tx, {
        usuarioId: params.usuarioId,
        entidad: 'JornadaCaja',
        entidadId: jId,
        accion: 'REABRIR_POR_ANULACION',
        motivo: params.motivo,
        ipOrigen: params.ipOrigen,
      });
    }
    await tx.movimientoCaja.updateMany({
      where: { id: { in: movs.map((m) => m.id) } },
      data: { estado: 'ANULADO' },
    });
    await recalcularCascadaCaja(tx, params.fechaDocumento);
    return { fechaEfectivaKardex: params.fechaDocumento };
  }

  // REVERSION_ACTUAL: mantiene cerrada la jornada pasada y registra contrapartida en fecha actual abierta
  const fechaComp = params.fechaReversion ?? parseFechaOperativa();
  for (const m of movs) {
    await registrarMovimientoCaja(tx, {
      fechaOperativa: fechaComp,
      tipo: m.tipo === 'INGRESO' ? 'EGRESO' : 'INGRESO',
      medioPago: m.medioPago,
      categoria: 'REVERSION',
      terceroId: m.terceroId,
      monto: m.monto.toString(),
      descripcion: `Reversión por anulación ${params.entidadOrigen}#${params.entidadOrigenId}: ${params.motivo}`,
      entidadOrigen: params.entidadOrigen,
      entidadOrigenId: params.entidadOrigenId,
      usuarioId: params.usuarioId,
    });
  }

  return { fechaEfectivaKardex: fechaComp };
}

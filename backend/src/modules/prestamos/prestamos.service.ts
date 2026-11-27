import {
  AccionAuditoria,
  EstadoPrestamo,
  MedioPago,
  MedioPagoPrestamo,
  MovimientoPrestamo,
  NaturalezaMovimientoCaja,
  Prestamo,
  Prisma,
  PrismaClient,
  TipoMovimientoCaja,
  TipoMovimientoPrestamo,
  TipoPrestamo,
} from '@prisma/client';
import { Decimal } from 'decimal.js';
import crypto from 'node:crypto';
import { z } from 'zod';
import { decimalToNumber, round2, toDecimal } from '../../utils/decimal.js';
import { AppError, NotFoundError } from '../../utils/errors.js';
import { serializarFechaOperativa } from '../../utils/fechas.js';
import { registrarAuditoria } from '../auditoria/auditoria.service.js';
import {
  obtenerSesionAbiertaOrThrow,
  registrarMovimientoCaja,
  reversarMovimientosCajaPorOrigen,
} from '../caja/caja.service.js';
import { crearPrestamoSchema, registrarPagoPrestamoSchema } from './prestamos.schemas.js';

const REV_MARKER_REGEX = /\[REV_DE:([0-9a-fA-F-]{36})\]/;

export function extraerIdsMovimientosRevertidos(movimientos: MovimientoPrestamo[]): Set<string> {
  const revertidos = new Set<string>();
  for (const m of movimientos) {
    if (m.tipoMovimiento === TipoMovimientoPrestamo.REVERSION && m.observaciones) {
      const match = m.observaciones.match(REV_MARKER_REGEX);
      if (match?.[1]) {
        revertidos.add(match[1]);
      }
    }
  }
  return revertidos;
}

export function serializarMovimientoPrestamo(
  m: MovimientoPrestamo & {
    usuario?: { id: string; username: string; nombre: string } | null;
  },
  revertidosSet?: Set<string>,
) {
  return {
    id: m.id,
    prestamoId: m.prestamoId,
    fecha: m.fecha,
    fechaOperativa: serializarFechaOperativa(m.fechaOperativa),
    tipoMovimiento: m.tipoMovimiento,
    montoTotal: decimalToNumber(m.montoTotal),
    abonoCapital: decimalToNumber(m.abonoCapital),
    montoIntereses: decimalToNumber(m.montoIntereses),
    medioPago: m.medioPago,
    movimientoCajaId: m.movimientoCajaId,
    revertido: revertidosSet ? revertidosSet.has(m.id) : false,
    observaciones: m.observaciones,
    usuarioId: m.usuarioId,
    usuario: m.usuario ?? null,
  };
}

export function serializarPrestamo(
  p: Prestamo & {
    usuario?: { id: string; username: string; nombre: string } | null;
    movimientos?: Array<
      MovimientoPrestamo & { usuario?: { id: string; username: string; nombre: string } | null }
    >;
  },
) {
  const movs = p.movimientos ?? [];
  const revertidosSet = extraerIdsMovimientosRevertidos(movs);

  let totalInteresesAcumulados = new Decimal(0);
  for (const m of movs) {
    if (m.tipoMovimiento === TipoMovimientoPrestamo.PAGO_CUOTA && !revertidosSet.has(m.id)) {
      totalInteresesAcumulados = totalInteresesAcumulados.plus(toDecimal(m.montoIntereses));
    }
  }

  return {
    id: p.id,
    tipo: p.tipo,
    subtipoTercero: p.subtipoTercero,
    nombreTercero: p.nombreTercero,
    documento: p.documento,
    telefono: p.telefono,
    fechaInicio: p.fechaInicio,
    montoPrincipal: decimalToNumber(p.montoPrincipal),
    saldoCapital: decimalToNumber(p.saldoCapital),
    totalInteresesAcumulados: totalInteresesAcumulados.toNumber(),
    estado: p.estado,
    observaciones: p.observaciones,
    usuarioId: p.usuarioId,
    usuario: p.usuario ?? null,
    ...(p.movimientos
      ? {
          movimientos: movs.map((m) => serializarMovimientoPrestamo(m, revertidosSet)),
        }
      : {}),
  };
}

export async function crearPrestamo(
  prisma: PrismaClient,
  input: z.infer<typeof crearPrestamoSchema>,
  ctx: { usuarioId: string; ipOrigen?: string | null },
) {
  return prisma.$transaction(async (tx) => {
    const sesionCaja = await obtenerSesionAbiertaOrThrow(tx);
    const montoPrincipal = toDecimal(input.montoPrincipal).toDecimalPlaces(
      2,
      Decimal.ROUND_HALF_UP,
    );

    const prestamo = await tx.prestamo.create({
      data: {
        tipo: input.tipo,
        subtipoTercero: input.subtipoTercero,
        nombreTercero: input.nombreTercero.trim(),
        documento: input.documento?.trim() || null,
        telefono: input.telefono?.trim() || null,
        montoPrincipal: round2(montoPrincipal),
        saldoCapital: round2(montoPrincipal),
        estado: EstadoPrestamo.ACTIVO,
        observaciones: input.observaciones?.trim() || null,
        usuarioId: ctx.usuarioId,
      },
    });

    const movDesembolsoId = crypto.randomUUID();
    let movimientoCajaId: string | null = null;

    if (input.medioPagoDesembolso !== MedioPagoPrestamo.EXTERNO_SIN_CAJA) {
      const medioCaja =
        input.medioPagoDesembolso === MedioPagoPrestamo.EFECTIVO
          ? MedioPago.EFECTIVO
          : MedioPago.TRANSFERENCIA;

      const esPorCobrar = input.tipo === TipoPrestamo.POR_COBRAR;

      const { movimiento } = await registrarMovimientoCaja(tx, {
        sesionCaja,
        tipo: esPorCobrar ? TipoMovimientoCaja.EGRESO : TipoMovimientoCaja.INGRESO,
        naturaleza: NaturalezaMovimientoCaja.PRESTAMO_CAPITAL,
        categoria: esPorCobrar ? 'Préstamo Concedido' : 'Desembolso de Préstamo Recibido',
        medioPago: medioCaja,
        monto: montoPrincipal,
        referenciaPago: input.referenciaPago || null,
        origenTipo: 'MOVIMIENTO_PRESTAMO',
        origenId: movDesembolsoId,
        observaciones:
          input.observaciones?.trim() ||
          `${esPorCobrar ? 'Préstamo concedido a' : 'Desembolso recibido de'} ${prestamo.nombreTercero}`,
        usuarioId: ctx.usuarioId,
      });

      movimientoCajaId = movimiento.id;
    }

    await tx.movimientoPrestamo.create({
      data: {
        id: movDesembolsoId,
        prestamoId: prestamo.id,
        fechaOperativa: sesionCaja.fechaOperativa,
        tipoMovimiento: TipoMovimientoPrestamo.DESEMBOLSO,
        montoTotal: round2(montoPrincipal),
        abonoCapital: '0.00',
        montoIntereses: '0.00',
        medioPago: input.medioPagoDesembolso,
        movimientoCajaId,
        observaciones: input.observaciones?.trim() || 'Desembolso inicial del préstamo',
        usuarioId: ctx.usuarioId,
      },
    });

    const completo = await tx.prestamo.findUniqueOrThrow({
      where: { id: prestamo.id },
      include: {
        usuario: { select: { id: true, username: true, nombre: true } },
        movimientos: {
          orderBy: { fecha: 'desc' },
          include: { usuario: { select: { id: true, username: true, nombre: true } } },
        },
      },
    });

    const serializado = serializarPrestamo(completo);

    await registrarAuditoria(tx, {
      usuarioId: ctx.usuarioId,
      entidad: 'Prestamo',
      entidadId: prestamo.id,
      accion: AccionAuditoria.CREAR,
      valorNuevo: serializado,
      motivo:
        input.observaciones?.trim() ||
        `Registro de préstamo ${input.tipo} (${prestamo.nombreTercero})`,
      ipOrigen: ctx.ipOrigen,
    });

    return serializado;
  });
}

export async function registrarPagoPrestamo(
  prisma: PrismaClient,
  prestamoId: string,
  input: z.infer<typeof registrarPagoPrestamoSchema>,
  ctx: { usuarioId: string; ipOrigen?: string | null },
) {
  return prisma.$transaction(async (tx) => {
    let sesionCaja = await obtenerSesionAbiertaOrThrow(tx);

    await tx.$queryRaw(
      Prisma.sql`SELECT "id" FROM "prestamos" WHERE "id" = ${prestamoId}::uuid FOR UPDATE`,
    );

    const prestamoAntes = await tx.prestamo.findUnique({
      where: { id: prestamoId },
      include: {
        usuario: { select: { id: true, username: true, nombre: true } },
        movimientos: {
          orderBy: { fecha: 'desc' },
          include: { usuario: { select: { id: true, username: true, nombre: true } } },
        },
      },
    });

    if (!prestamoAntes) {
      throw new NotFoundError('Préstamo no encontrado.');
    }
    if (prestamoAntes.estado !== EstadoPrestamo.ACTIVO) {
      throw new AppError(
        `No se pueden registrar pagos sobre un préstamo en estado ${prestamoAntes.estado}.`,
        422,
        'LOAN_NOT_ACTIVE',
      );
    }

    if (
      prestamoAntes.tipo === TipoPrestamo.POR_COBRAR &&
      input.medioPago === MedioPagoPrestamo.EXTERNO_SIN_CAJA
    ) {
      throw new AppError(
        'El cobro de un préstamo concedido (POR_COBRAR) debe ingresar a Caja en EFECTIVO o TRANSFERENCIA.',
        422,
        'INVALID_LOAN_PAYMENT_METHOD',
      );
    }

    const abonoCapital = toDecimal(input.abonoCapital).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
    const montoIntereses = toDecimal(input.montoIntereses).toDecimalPlaces(
      2,
      Decimal.ROUND_HALF_UP,
    );
    const montoTotal = abonoCapital.plus(montoIntereses);
    const saldoCapitalActual = toDecimal(prestamoAntes.saldoCapital);

    if (abonoCapital.gt(saldoCapitalActual)) {
      throw new AppError(
        `El abono a capital ($${round2(abonoCapital)}) supera el saldo de capital vigente ($${round2(saldoCapitalActual)}).`,
        422,
        'CAPITAL_PAYMENT_EXCEEDS_BALANCE',
      );
    }

    const movCuotaId = crypto.randomUUID();
    let movimientoCajaPrincipalId: string | null = null;

    if (input.medioPago !== MedioPagoPrestamo.EXTERNO_SIN_CAJA) {
      const medioCaja =
        input.medioPago === MedioPagoPrestamo.EFECTIVO
          ? MedioPago.EFECTIVO
          : MedioPago.TRANSFERENCIA;
      const esPorCobrar = prestamoAntes.tipo === TipoPrestamo.POR_COBRAR;
      const tipoCaja = esPorCobrar ? TipoMovimientoCaja.INGRESO : TipoMovimientoCaja.EGRESO;

      // 1. Movimiento de Capital (PRESTAMO_CAPITAL)
      if (abonoCapital.gt(0)) {
        const resCap = await registrarMovimientoCaja(tx, {
          sesionCaja,
          tipo: tipoCaja,
          naturaleza: NaturalezaMovimientoCaja.PRESTAMO_CAPITAL,
          categoria: esPorCobrar
            ? 'Cobro / Devolución de Préstamo Concedido'
            : 'Pago de Préstamo Externo (Capital)',
          medioPago: medioCaja,
          monto: abonoCapital,
          referenciaPago: input.referenciaPago || null,
          origenTipo: 'MOVIMIENTO_PRESTAMO',
          origenId: movCuotaId,
          observaciones:
            input.observaciones?.trim() ||
            `Abono a capital de préstamo (${prestamoAntes.nombreTercero})`,
          usuarioId: ctx.usuarioId,
        });
        sesionCaja = resCap.sesionActualizada;
        movimientoCajaPrincipalId = resCap.movimiento.id;
      }

      // 2. Movimiento separado de Intereses (GASTO_FINANCIERO o INGRESO_FINANCIERO) — Spec §15.2, §18.2
      if (montoIntereses.gt(0)) {
        const resInt = await registrarMovimientoCaja(tx, {
          sesionCaja,
          tipo: tipoCaja,
          naturaleza: esPorCobrar
            ? NaturalezaMovimientoCaja.INGRESO_FINANCIERO
            : NaturalezaMovimientoCaja.GASTO_FINANCIERO,
          categoria: esPorCobrar
            ? 'Intereses Cobrados sobre Préstamo'
            : 'Pago de Préstamo Externo (Intereses)',
          medioPago: medioCaja,
          monto: montoIntereses,
          referenciaPago: input.referenciaPago || null,
          origenTipo: 'MOVIMIENTO_PRESTAMO',
          origenId: movCuotaId,
          observaciones:
            input.observaciones?.trim() ||
            `Intereses de préstamo (${prestamoAntes.nombreTercero})`,
          usuarioId: ctx.usuarioId,
        });
        sesionCaja = resInt.sesionActualizada;
        if (!movimientoCajaPrincipalId) {
          movimientoCajaPrincipalId = resInt.movimiento.id;
        }
      }
    }

    await tx.movimientoPrestamo.create({
      data: {
        id: movCuotaId,
        prestamoId: prestamoAntes.id,
        fechaOperativa: sesionCaja.fechaOperativa,
        tipoMovimiento: TipoMovimientoPrestamo.PAGO_CUOTA,
        montoTotal: round2(montoTotal),
        abonoCapital: round2(abonoCapital),
        montoIntereses: round2(montoIntereses),
        medioPago: input.medioPago,
        movimientoCajaId: movimientoCajaPrincipalId,
        observaciones: input.observaciones?.trim() || null,
        usuarioId: ctx.usuarioId,
      },
    });

    const nuevoSaldoCapital = saldoCapitalActual.minus(abonoCapital);
    const nuevoEstado = nuevoSaldoCapital.eq(0) ? EstadoPrestamo.PAGADO : EstadoPrestamo.ACTIVO;

    const prestamoDespues = await tx.prestamo.update({
      where: { id: prestamoAntes.id },
      data: {
        saldoCapital: round2(nuevoSaldoCapital),
        estado: nuevoEstado,
      },
      include: {
        usuario: { select: { id: true, username: true, nombre: true } },
        movimientos: {
          orderBy: { fecha: 'desc' },
          include: { usuario: { select: { id: true, username: true, nombre: true } } },
        },
      },
    });

    const serialAntes = serializarPrestamo(prestamoAntes);
    const serialDespues = serializarPrestamo(prestamoDespues);

    await registrarAuditoria(tx, {
      usuarioId: ctx.usuarioId,
      entidad: 'Prestamo',
      entidadId: prestamoId,
      accion: AccionAuditoria.ACTUALIZAR,
      valorAnterior: serialAntes,
      valorNuevo: serialDespues,
      motivo:
        input.observaciones?.trim() ||
        `Cuota préstamo (${prestamoAntes.nombreTercero}): Capital $${round2(abonoCapital)} + Intereses $${round2(montoIntereses)}`,
      ipOrigen: ctx.ipOrigen,
    });

    return serialDespues;
  });
}

export async function revertirCuotaPrestamo(
  prisma: PrismaClient,
  prestamoId: string,
  movimientoPrestamoId: string,
  motivo: string,
  ctx: { usuarioId: string; ipOrigen?: string | null },
) {
  return prisma.$transaction(async (tx) => {
    const sesionAbierta = await obtenerSesionAbiertaOrThrow(tx);

    await tx.$queryRaw(
      Prisma.sql`SELECT "id" FROM "prestamos" WHERE "id" = ${prestamoId}::uuid FOR UPDATE`,
    );

    const prestamoAntes = await tx.prestamo.findUnique({
      where: { id: prestamoId },
      include: {
        usuario: { select: { id: true, username: true, nombre: true } },
        movimientos: {
          orderBy: { fecha: 'desc' },
          include: { usuario: { select: { id: true, username: true, nombre: true } } },
        },
      },
    });

    if (!prestamoAntes) {
      throw new NotFoundError('Préstamo no encontrado.');
    }
    if (prestamoAntes.estado === EstadoPrestamo.ANULADO) {
      throw new AppError('El préstamo se encuentra ANULADO.', 422, 'LOAN_ANNULLED');
    }

    const movOrig = prestamoAntes.movimientos.find((m) => m.id === movimientoPrestamoId);
    if (!movOrig) {
      throw new NotFoundError('Movimiento de préstamo no encontrado.');
    }
    if (movOrig.tipoMovimiento !== TipoMovimientoPrestamo.PAGO_CUOTA) {
      throw new AppError(
        'Solo pueden revertirse individualmente movimientos de tipo PAGO_CUOTA. Para revertir el desembolso inicial utilice la opción Anular Préstamo.',
        422,
        'ONLY_INSTALLMENTS_REVERSIBLE',
      );
    }

    const revertidosSet = extraerIdsMovimientosRevertidos(prestamoAntes.movimientos);
    if (revertidosSet.has(movOrig.id)) {
      throw new AppError('Esta cuota ya fue revertida anteriormente.', 422, 'ALREADY_REVERSED');
    }

    await reversarMovimientosCajaPorOrigen(tx, {
      sesionAbierta,
      origenTipo: 'MOVIMIENTO_PRESTAMO',
      origenId: movOrig.id,
      motivo,
      usuarioId: ctx.usuarioId,
    });

    await tx.movimientoPrestamo.create({
      data: {
        prestamoId: prestamoAntes.id,
        fechaOperativa: sesionAbierta.fechaOperativa,
        tipoMovimiento: TipoMovimientoPrestamo.REVERSION,
        montoTotal: movOrig.montoTotal,
        abonoCapital: movOrig.abonoCapital,
        montoIntereses: movOrig.montoIntereses,
        medioPago: movOrig.medioPago,
        observaciones: `[REV_DE:${movOrig.id}] Reversión de cuota: ${motivo.trim()}`,
        usuarioId: ctx.usuarioId,
      },
    });

    const saldoRestaurado = toDecimal(prestamoAntes.saldoCapital).plus(
      toDecimal(movOrig.abonoCapital),
    );

    const prestamoDespues = await tx.prestamo.update({
      where: { id: prestamoAntes.id },
      data: {
        saldoCapital: round2(saldoRestaurado),
        estado: EstadoPrestamo.ACTIVO,
      },
      include: {
        usuario: { select: { id: true, username: true, nombre: true } },
        movimientos: {
          orderBy: { fecha: 'desc' },
          include: { usuario: { select: { id: true, username: true, nombre: true } } },
        },
      },
    });

    const serialAntes = serializarPrestamo(prestamoAntes);
    const serialDespues = serializarPrestamo(prestamoDespues);

    await registrarAuditoria(tx, {
      usuarioId: ctx.usuarioId,
      entidad: 'Prestamo',
      entidadId: prestamoId,
      accion: AccionAuditoria.REVERTIR,
      valorAnterior: serialAntes,
      valorNuevo: serialDespues,
      motivo: motivo.trim(),
      ipOrigen: ctx.ipOrigen,
    });

    return serialDespues;
  });
}

export async function anularPrestamo(
  prisma: PrismaClient,
  prestamoId: string,
  motivo: string,
  ctx: { usuarioId: string; ipOrigen?: string | null },
) {
  return prisma.$transaction(async (tx) => {
    const sesionAbierta = await obtenerSesionAbiertaOrThrow(tx);

    await tx.$queryRaw(
      Prisma.sql`SELECT "id" FROM "prestamos" WHERE "id" = ${prestamoId}::uuid FOR UPDATE`,
    );

    const antes = await tx.prestamo.findUnique({
      where: { id: prestamoId },
      include: {
        usuario: { select: { id: true, username: true, nombre: true } },
        movimientos: {
          orderBy: { fecha: 'desc' },
          include: { usuario: { select: { id: true, username: true, nombre: true } } },
        },
      },
    });

    if (!antes) {
      throw new NotFoundError('Préstamo no encontrado.');
    }
    if (antes.estado === EstadoPrestamo.ANULADO) {
      throw new AppError('El préstamo ya se encuentra ANULADO.', 422, 'ALREADY_ANNULLED');
    }

    const revertidosSet = extraerIdsMovimientosRevertidos(antes.movimientos);
    const cuotasActivas = antes.movimientos.filter(
      (m) => m.tipoMovimiento === TipoMovimientoPrestamo.PAGO_CUOTA && !revertidosSet.has(m.id),
    );

    if (cuotasActivas.length > 0) {
      throw new AppError(
        `No se puede anular el préstamo porque tiene ${cuotasActivas.length} cuota(s)/abono(s) activos registrados. Revierta primero dichas cuotas.`,
        422,
        'HAS_ACTIVE_DEPENDENTS',
      );
    }

    const movDesembolso = antes.movimientos.find(
      (m) => m.tipoMovimiento === TipoMovimientoPrestamo.DESEMBOLSO,
    );

    if (movDesembolso) {
      await reversarMovimientosCajaPorOrigen(tx, {
        sesionAbierta,
        origenTipo: 'MOVIMIENTO_PRESTAMO',
        origenId: movDesembolso.id,
        motivo,
        usuarioId: ctx.usuarioId,
      });

      await tx.movimientoPrestamo.create({
        data: {
          prestamoId: antes.id,
          fechaOperativa: sesionAbierta.fechaOperativa,
          tipoMovimiento: TipoMovimientoPrestamo.REVERSION,
          montoTotal: movDesembolso.montoTotal,
          abonoCapital: '0.00',
          montoIntereses: '0.00',
          medioPago: movDesembolso.medioPago,
          observaciones: `[REV_DE:${movDesembolso.id}] Anulación total de préstamo: ${motivo.trim()}`,
          usuarioId: ctx.usuarioId,
        },
      });
    }

    const despues = await tx.prestamo.update({
      where: { id: prestamoId },
      data: {
        saldoCapital: '0.00',
        estado: EstadoPrestamo.ANULADO,
        observaciones: antes.observaciones
          ? `${antes.observaciones} | ANULADO: ${motivo.trim()}`
          : `ANULADO: ${motivo.trim()}`,
      },
      include: {
        usuario: { select: { id: true, username: true, nombre: true } },
        movimientos: {
          orderBy: { fecha: 'desc' },
          include: { usuario: { select: { id: true, username: true, nombre: true } } },
        },
      },
    });

    const serialAntes = serializarPrestamo(antes);
    const serialDespues = serializarPrestamo(despues);

    await registrarAuditoria(tx, {
      usuarioId: ctx.usuarioId,
      entidad: 'Prestamo',
      entidadId: prestamoId,
      accion: AccionAuditoria.ANULAR,
      valorAnterior: serialAntes,
      valorNuevo: serialDespues,
      motivo: motivo.trim(),
      ipOrigen: ctx.ipOrigen,
    });

    return serialDespues;
  });
}

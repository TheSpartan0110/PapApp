import {
  AccionAuditoria,
  EstadoOperacion,
  EstadoSesionCaja,
  MedioPago,
  MovimientoCaja,
  NaturalezaMovimientoCaja,
  Prisma,
  PrismaClient,
  SesionCaja,
  TipoMovimientoCaja,
} from '@prisma/client';
import { Decimal } from 'decimal.js';
import crypto from 'node:crypto';
import { decimalOrNullToNumber, decimalToNumber, round2, toDecimal } from '../../utils/decimal.js';
import { AppError, ConflictError, NotFoundError } from '../../utils/errors.js';
import {
  obtenerFechaHoyLocal,
  parseFechaOperativa,
  serializarFechaOperativa,
} from '../../utils/fechas.js';
import { registrarAuditoria } from '../auditoria/auditoria.service.js';
import { generarSiguienteConsecutivo } from '../configuracion/configuracion.service.js';

export type DbClient = Prisma.TransactionClient | PrismaClient;

export interface RegistrarMovimientoCajaInput {
  sesionCaja: SesionCaja;
  tipo: TipoMovimientoCaja;
  naturaleza: NaturalezaMovimientoCaja;
  categoria: string;
  medioPago: MedioPago;
  monto: Decimal.Value;
  referenciaPago?: string | null;
  origenTipo?: string | null;
  origenId?: string | null;
  rubroCostoCompra?: string | null;
  observaciones?: string | null;
  usuarioId: string;
}

export function serializarSesionCaja(s: SesionCaja & {
  abiertaPor?: { id: string; username: string; nombre: string } | null;
  cerradaPor?: { id: string; username: string; nombre: string } | null;
}) {
  return {
    id: s.id,
    consecutivoCierre: s.consecutivoCierre,
    fechaOperativa: serializarFechaOperativa(s.fechaOperativa),
    estado: s.estado,
    saldoInicialEfectivo: decimalToNumber(s.saldoInicialEfectivo),
    saldoInicialTransferencia: decimalToNumber(s.saldoInicialTransferencia),
    totalEntradasEfectivo: decimalToNumber(s.totalEntradasEfectivo),
    totalSalidasEfectivo: decimalToNumber(s.totalSalidasEfectivo),
    saldoEsperadoEfectivo: decimalToNumber(s.saldoEsperadoEfectivo),
    saldoRealEfectivo: decimalOrNullToNumber(s.saldoRealEfectivo),
    diferenciaEfectivo: decimalOrNullToNumber(s.diferenciaEfectivo),
    totalEntradasTransferencia: decimalToNumber(s.totalEntradasTransferencia),
    totalSalidasTransferencia: decimalToNumber(s.totalSalidasTransferencia),
    saldoEsperadoTransferencia: decimalToNumber(s.saldoEsperadoTransferencia),
    saldoRealTransferencia: decimalOrNullToNumber(s.saldoRealTransferencia),
    diferenciaTransferencia: decimalOrNullToNumber(s.diferenciaTransferencia),
    observacionesApertura: s.observacionesApertura,
    observacionesCierre: s.observacionesCierre,
    fechaApertura: s.fechaApertura,
    fechaCierre: s.fechaCierre,
    abiertaPorId: s.abiertaPorId,
    abiertaPor: s.abiertaPor ?? null,
    cerradaPorId: s.cerradaPorId,
    cerradaPor: s.cerradaPor ?? null,
  };
}

export function serializarMovimientoCaja(m: MovimientoCaja & {
  usuario?: { id: string; username: string; nombre: string } | null;
}) {
  return {
    id: m.id,
    sesionCajaId: m.sesionCajaId,
    fecha: m.fecha,
    fechaOperativa: serializarFechaOperativa(m.fechaOperativa),
    tipo: m.tipo,
    naturaleza: m.naturaleza,
    categoria: m.categoria,
    medioPago: m.medioPago,
    monto: decimalToNumber(m.monto),
    referenciaPago: m.referenciaPago,
    origenTipo: m.origenTipo,
    origenId: m.origenId,
    rubroCostoCompra: m.rubroCostoCompra,
    estado: m.estado,
    observaciones: m.observaciones,
    usuarioId: m.usuarioId,
    usuario: m.usuario ?? null,
  };
}

/**
 * Bloquea la fila de la sesión de caja abierta en PostgreSQL y la retorna.
 * Exige obligatoriamente que exista una jornada ABIERTA antes de cualquier movimiento monetario.
 */
export async function obtenerSesionAbiertaOrThrow(tx: DbClient): Promise<SesionCaja> {
  await tx.$queryRaw`SELECT "id" FROM "sesiones_caja" WHERE "estado" = 'ABIERTA' FOR UPDATE`;

  const sesion = await tx.sesionCaja.findFirst({
    where: { estado: EstadoSesionCaja.ABIERTA },
  });

  if (!sesion) {
    throw new AppError(
      'No existe una Sesión de Caja ABIERTA. Abra la jornada de caja antes de registrar operaciones monetarias.',
      422,
      'CASH_SESSION_REQUIRED',
    );
  }

  return sesion;
}

/**
 * Registra un movimiento en la sesión de caja abierta y recalcula los totales esperados
 * separando estrictamente Efectivo y Transferencias (Spec §14.1, §17.1).
 */
export async function registrarMovimientoCaja(
  tx: DbClient,
  input: RegistrarMovimientoCajaInput,
): Promise<{ movimiento: MovimientoCaja; sesionActualizada: SesionCaja }> {
  const monto = toDecimal(input.monto).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
  if (monto.lte(0)) {
    throw new AppError('El monto del movimiento de caja debe ser mayor a cero.', 422, 'INVALID_CASH_AMOUNT');
  }

  const sesionActual = await tx.sesionCaja.findUnique({ where: { id: input.sesionCaja.id } });
  if (!sesionActual || sesionActual.estado !== EstadoSesionCaja.ABIERTA) {
    throw new AppError('La sesión de caja indicada no se encuentra ABIERTA.', 422, 'CASH_SESSION_CLOSED');
  }

  const movimiento = await tx.movimientoCaja.create({
    data: {
      sesionCajaId: sesionActual.id,
      fechaOperativa: sesionActual.fechaOperativa,
      tipo: input.tipo,
      naturaleza: input.naturaleza,
      categoria: input.categoria.trim(),
      medioPago: input.medioPago,
      monto: round2(monto),
      referenciaPago: input.referenciaPago?.trim() || null,
      origenTipo: input.origenTipo || null,
      origenId: input.origenId || null,
      rubroCostoCompra: input.rubroCostoCompra || null,
      estado: EstadoOperacion.ACTIVA,
      observaciones: input.observaciones?.trim() || null,
      usuarioId: input.usuarioId,
    },
  });

  let totalEntradasEfectivo = toDecimal(sesionActual.totalEntradasEfectivo);
  let totalSalidasEfectivo = toDecimal(sesionActual.totalSalidasEfectivo);
  let totalEntradasTransferencia = toDecimal(sesionActual.totalEntradasTransferencia);
  let totalSalidasTransferencia = toDecimal(sesionActual.totalSalidasTransferencia);

  if (input.medioPago === MedioPago.EFECTIVO) {
    if (input.tipo === TipoMovimientoCaja.INGRESO) {
      totalEntradasEfectivo = totalEntradasEfectivo.plus(monto);
    } else {
      totalSalidasEfectivo = totalSalidasEfectivo.plus(monto);
    }
  } else {
    if (input.tipo === TipoMovimientoCaja.INGRESO) {
      totalEntradasTransferencia = totalEntradasTransferencia.plus(monto);
    } else {
      totalSalidasTransferencia = totalSalidasTransferencia.plus(monto);
    }
  }

  const saldoEsperadoEfectivo = toDecimal(sesionActual.saldoInicialEfectivo)
    .plus(totalEntradasEfectivo)
    .minus(totalSalidasEfectivo);

  const saldoEsperadoTransferencia = toDecimal(sesionActual.saldoInicialTransferencia)
    .plus(totalEntradasTransferencia)
    .minus(totalSalidasTransferencia);

  const sesionActualizada = await tx.sesionCaja.update({
    where: { id: sesionActual.id },
    data: {
      totalEntradasEfectivo: round2(totalEntradasEfectivo),
      totalSalidasEfectivo: round2(totalSalidasEfectivo),
      saldoEsperadoEfectivo: round2(saldoEsperadoEfectivo),
      totalEntradasTransferencia: round2(totalEntradasTransferencia),
      totalSalidasTransferencia: round2(totalSalidasTransferencia),
      saldoEsperadoTransferencia: round2(saldoEsperadoTransferencia),
    },
  });

  return { movimiento, sesionActualizada };
}

/**
 * Reversa de forma inmutable todos los movimientos de caja activos asociados a un documento origen:
 * - Si el movimiento pertenece a la misma sesión ABIERTA actual, pasa a estado ANULADA y descuenta
 *   su monto del acumulador de entradas/salidas para no inflar el arqueo del día con errores anulados.
 * - Si pertenece a una sesión ya CERRADA, preserva intacto el cierre histórico y registra una
 *   contrapartida compensatoria (REVERSION_ANULACION) dentro de la sesión ABIERTA actual (Spec §21.2.5).
 */
export async function reversarMovimientosCajaPorOrigen(
  tx: DbClient,
  input: {
    sesionAbierta: SesionCaja;
    origenTipo: string;
    origenId: string;
    motivo: string;
    usuarioId: string;
  },
): Promise<SesionCaja> {
  const movimientosActivos = await tx.movimientoCaja.findMany({
    where: {
      origenTipo: input.origenTipo,
      origenId: input.origenId,
      estado: EstadoOperacion.ACTIVA,
    },
    orderBy: { fecha: 'asc' },
  });

  if (movimientosActivos.length === 0) {
    return input.sesionAbierta;
  }

  let sesionActual = await tx.sesionCaja.findUnique({ where: { id: input.sesionAbierta.id } });
  if (!sesionActual || sesionActual.estado !== EstadoSesionCaja.ABIERTA) {
    throw new AppError('La sesión de caja indicada no se encuentra ABIERTA.', 422, 'CASH_SESSION_CLOSED');
  }

  const motivoLimpio = input.motivo.trim();

  for (const mov of movimientosActivos) {
    if (mov.sesionCajaId === sesionActual.id) {
      const monto = toDecimal(mov.monto).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);

      await tx.movimientoCaja.update({
        where: { id: mov.id },
        data: {
          estado: EstadoOperacion.ANULADA,
          observaciones: mov.observaciones
            ? `${mov.observaciones} | ANULADO: ${motivoLimpio}`
            : `ANULADO: ${motivoLimpio}`,
        },
      });

      let totalEntradasEfectivo = toDecimal(sesionActual.totalEntradasEfectivo);
      let totalSalidasEfectivo = toDecimal(sesionActual.totalSalidasEfectivo);
      let totalEntradasTransferencia = toDecimal(sesionActual.totalEntradasTransferencia);
      let totalSalidasTransferencia = toDecimal(sesionActual.totalSalidasTransferencia);

      if (mov.medioPago === MedioPago.EFECTIVO) {
        if (mov.tipo === TipoMovimientoCaja.INGRESO) {
          totalEntradasEfectivo = totalEntradasEfectivo.minus(monto);
        } else {
          totalSalidasEfectivo = totalSalidasEfectivo.minus(monto);
        }
      } else {
        if (mov.tipo === TipoMovimientoCaja.INGRESO) {
          totalEntradasTransferencia = totalEntradasTransferencia.minus(monto);
        } else {
          totalSalidasTransferencia = totalSalidasTransferencia.minus(monto);
        }
      }

      const saldoEsperadoEfectivo = toDecimal(sesionActual.saldoInicialEfectivo)
        .plus(totalEntradasEfectivo)
        .minus(totalSalidasEfectivo);

      const saldoEsperadoTransferencia = toDecimal(sesionActual.saldoInicialTransferencia)
        .plus(totalEntradasTransferencia)
        .minus(totalSalidasTransferencia);

      sesionActual = await tx.sesionCaja.update({
        where: { id: sesionActual.id },
        data: {
          totalEntradasEfectivo: round2(totalEntradasEfectivo),
          totalSalidasEfectivo: round2(totalSalidasEfectivo),
          saldoEsperadoEfectivo: round2(saldoEsperadoEfectivo),
          totalEntradasTransferencia: round2(totalEntradasTransferencia),
          totalSalidasTransferencia: round2(totalSalidasTransferencia),
          saldoEsperadoTransferencia: round2(saldoEsperadoTransferencia),
        },
      });
    } else {
      const tipoInverso =
        mov.tipo === TipoMovimientoCaja.INGRESO
          ? TipoMovimientoCaja.EGRESO
          : TipoMovimientoCaja.INGRESO;

      const res = await registrarMovimientoCaja(tx, {
        sesionCaja: sesionActual,
        tipo: tipoInverso,
        naturaleza: NaturalezaMovimientoCaja.REVERSION_ANULACION,
        categoria: `Reversión Anulación (${mov.categoria})`,
        medioPago: mov.medioPago,
        monto: mov.monto,
        referenciaPago: mov.referenciaPago,
        origenTipo: input.origenTipo,
        origenId: input.origenId,
        observaciones: `Contrapartida en sesión abierta por anulación de jornada cerrada: ${motivoLimpio}`,
        usuarioId: input.usuarioId,
      });

      sesionActual = res.sesionActualizada;
    }
  }

  return sesionActual;
}

export async function abrirSesionCaja(
  prisma: PrismaClient,
  input: {
    fechaOperativa?: string;
    saldoInicialEfectivo: number;
    saldoInicialTransferencia: number;
    observacionesApertura?: string | null;
  },
  ctx: { usuarioId: string; ipOrigen?: string | null },
) {
  const fechaStr = input.fechaOperativa || obtenerFechaHoyLocal();
  let fechaOperativaDate: Date;
  try {
    fechaOperativaDate = parseFechaOperativa(fechaStr);
  } catch (err) {
    throw new AppError(err instanceof Error ? err.message : 'Fecha operativa inválida', 422, 'INVALID_DATE');
  }

  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "sesiones_caja" WHERE "estado" = 'ABIERTA' FOR UPDATE`;

    const abiertaExistente = await tx.sesionCaja.findFirst({
      where: { estado: EstadoSesionCaja.ABIERTA },
    });
    if (abiertaExistente) {
      throw new ConflictError(
        `Ya existe una Sesión de Caja ABIERTA con fecha operativa ${serializarFechaOperativa(abiertaExistente.fechaOperativa)}. Ciérrela antes de abrir una nueva.`,
      );
    }

    const mismaFechaCerrada = await tx.sesionCaja.findFirst({
      where: {
        fechaOperativa: fechaOperativaDate,
        estado: EstadoSesionCaja.CERRADA,
      },
    });
    if (mismaFechaCerrada) {
      throw new ConflictError(
        `La jornada operativa ${fechaStr} ya fue CERRADA (${mismaFechaCerrada.consecutivoCierre || 'sin consecutivo'}) y es inmutable.`,
      );
    }

    const ultimaCerrada = await tx.sesionCaja.findFirst({
      where: { estado: EstadoSesionCaja.CERRADA },
      orderBy: [{ fechaOperativa: 'desc' }, { fechaCierre: 'desc' }],
    });

    if (ultimaCerrada && fechaOperativaDate <= ultimaCerrada.fechaOperativa) {
      throw new AppError(
        `La nueva fecha operativa (${fechaStr}) debe ser posterior al último cierre registrado (${serializarFechaOperativa(ultimaCerrada.fechaOperativa)}).`,
        422,
        'INVALID_OPERATING_DATE_ORDER',
      );
    }

    // Spec §14.2: hereda automáticamente el Saldo Real declarado en el cierre anterior;
    // únicamente cuando no existen sesiones previas se toman los saldos iniciales enviados.
    const saldoInicialEfectivo = ultimaCerrada
      ? toDecimal(ultimaCerrada.saldoRealEfectivo ?? ultimaCerrada.saldoEsperadoEfectivo)
      : toDecimal(input.saldoInicialEfectivo);

    const saldoInicialTransferencia = ultimaCerrada
      ? toDecimal(ultimaCerrada.saldoRealTransferencia ?? ultimaCerrada.saldoEsperadoTransferencia)
      : toDecimal(input.saldoInicialTransferencia);

    const creada = await tx.sesionCaja.create({
      data: {
        fechaOperativa: fechaOperativaDate,
        estado: EstadoSesionCaja.ABIERTA,
        saldoInicialEfectivo: round2(saldoInicialEfectivo),
        saldoInicialTransferencia: round2(saldoInicialTransferencia),
        totalEntradasEfectivo: '0.00',
        totalSalidasEfectivo: '0.00',
        saldoEsperadoEfectivo: round2(saldoInicialEfectivo),
        totalEntradasTransferencia: '0.00',
        totalSalidasTransferencia: '0.00',
        saldoEsperadoTransferencia: round2(saldoInicialTransferencia),
        observacionesApertura: input.observacionesApertura?.trim() || null,
        abiertaPorId: ctx.usuarioId,
      },
      include: {
        abiertaPor: { select: { id: true, username: true, nombre: true } },
      },
    });

    const serializada = serializarSesionCaja(creada);

    await registrarAuditoria(tx, {
      usuarioId: ctx.usuarioId,
      entidad: 'SesionCaja',
      entidadId: creada.id,
      accion: AccionAuditoria.ABRIR_CAJA,
      valorNuevo: serializada,
      motivo:
        input.observacionesApertura?.trim() ||
        (ultimaCerrada
          ? `Apertura de caja heredando saldos del cierre ${ultimaCerrada.consecutivoCierre || serializarFechaOperativa(ultimaCerrada.fechaOperativa)}`
          : 'Apertura inicial histórica de caja'),
      ipOrigen: ctx.ipOrigen,
    });

    return serializada;
  });
}

/**
 * Registra un ingreso operativo manual ("Otros Ingresos Operativos") o un Gasto Operativo
 * categorizado en la sesión ABIERTA actual (Spec §14.3, §14.4).
 */
export async function registrarMovimientoManualCaja(
  prisma: PrismaClient,
  input: {
    tipo: TipoMovimientoCaja;
    categoria: string;
    medioPago: MedioPago;
    monto: number;
    referenciaPago?: string | null;
    observaciones?: string | null;
  },
  ctx: { usuarioId: string; ipOrigen?: string | null },
) {
  return prisma.$transaction(async (tx) => {
    const sesionCaja = await obtenerSesionAbiertaOrThrow(tx);
    const origenManualId = crypto.randomUUID();
    const naturaleza =
      input.tipo === TipoMovimientoCaja.INGRESO
        ? NaturalezaMovimientoCaja.INGRESO_OPERATIVO
        : NaturalezaMovimientoCaja.GASTO_OPERATIVO;

    const { movimiento } = await registrarMovimientoCaja(tx, {
      sesionCaja,
      tipo: input.tipo,
      naturaleza,
      categoria: input.categoria,
      medioPago: input.medioPago,
      monto: input.monto,
      referenciaPago: input.referenciaPago || null,
      origenTipo: 'MANUAL_CAJA',
      origenId: origenManualId,
      observaciones: input.observaciones || null,
      usuarioId: ctx.usuarioId,
    });

    const completo = await tx.movimientoCaja.findUnique({
      where: { id: movimiento.id },
      include: { usuario: { select: { id: true, username: true, nombre: true } } },
    });

    const serializado = serializarMovimientoCaja(completo ?? movimiento);

    await registrarAuditoria(tx, {
      usuarioId: ctx.usuarioId,
      entidad: 'MovimientoCaja',
      entidadId: movimiento.id,
      accion: AccionAuditoria.CREAR,
      valorNuevo: serializado,
      motivo:
        input.observaciones?.trim() ||
        `Registro manual en caja (${input.tipo}: ${input.categoria})`,
      ipOrigen: ctx.ipOrigen,
    });

    return serializado;
  });
}

/**
 * Anula de forma segura únicamente movimientos manuales de caja (GASTO_OPERATIVO / INGRESO_OPERATIVO).
 * Si el movimiento fue originado por Compra, Venta, Cartera o Préstamo, exige anular dicho documento origen.
 */
export async function anularMovimientoManualCaja(
  prisma: PrismaClient,
  movimientoId: string,
  motivo: string,
  ctx: { usuarioId: string; ipOrigen?: string | null },
) {
  return prisma.$transaction(async (tx) => {
    const sesionAbierta = await obtenerSesionAbiertaOrThrow(tx);

    await tx.$queryRaw(
      Prisma.sql`SELECT "id" FROM "movimientos_caja" WHERE "id" = ${movimientoId}::uuid FOR UPDATE`,
    );

    const movAntes = await tx.movimientoCaja.findUnique({
      where: { id: movimientoId },
      include: { usuario: { select: { id: true, username: true, nombre: true } } },
    });

    if (!movAntes) {
      throw new NotFoundError('Movimiento de caja no encontrado.');
    }
    if (movAntes.estado === EstadoOperacion.ANULADA) {
      throw new AppError('Este movimiento de caja ya fue anulado.', 422, 'ALREADY_ANNULLED');
    }

    if (movAntes.origenTipo !== 'MANUAL_CAJA' || !movAntes.origenId) {
      throw new AppError(
        `Este movimiento fue generado automáticamente por "${movAntes.origenTipo || movAntes.naturaleza}". Anule el documento origen correspondiente para mantener la integridad contable.`,
        422,
        'CANNOT_ANNUL_AUTOMATIC_CASH_MOVEMENT',
      );
    }

    const yaRevertidoEnAbierta = await tx.movimientoCaja.findMany({
      where: {
        origenTipo: 'MANUAL_CAJA',
        origenId: movAntes.origenId,
        naturaleza: NaturalezaMovimientoCaja.REVERSION_ANULACION,
        estado: EstadoOperacion.ACTIVA,
      },
    });
    if (yaRevertidoEnAbierta.length > 0) {
      throw new AppError(
        'Este movimiento manual de una sesión cerrada ya fue revertido previamente.',
        422,
        'ALREADY_ANNULLED',
      );
    }

    await reversarMovimientosCajaPorOrigen(tx, {
      sesionAbierta,
      origenTipo: 'MANUAL_CAJA',
      origenId: movAntes.origenId,
      motivo,
      usuarioId: ctx.usuarioId,
    });

    const movDespues = await tx.movimientoCaja.findUnique({
      where: { id: movimientoId },
      include: { usuario: { select: { id: true, username: true, nombre: true } } },
    });

    const serialAntes = serializarMovimientoCaja(movAntes);
    const serialDespues = serializarMovimientoCaja(movDespues ?? movAntes);

    await registrarAuditoria(tx, {
      usuarioId: ctx.usuarioId,
      entidad: 'MovimientoCaja',
      entidadId: movimientoId,
      accion: AccionAuditoria.ANULAR,
      valorAnterior: serialAntes,
      valorNuevo: serialDespues,
      motivo: motivo.trim(),
      ipOrigen: ctx.ipOrigen,
    });

    return serialDespues;
  });
}

/**
 * Ejecuta el Cierre Diario de Caja (CC-######) conciliando de forma independiente Efectivo y Transferencias,
 * generando ajustes automáticos auditados si hay diferencias y bloqueando de forma permanente la jornada (Spec §17).
 */
export async function cerrarSesionCaja(
  prisma: PrismaClient,
  input: {
    saldoRealEfectivo: number;
    saldoRealTransferencia: number;
    observacionesCierre?: string | null;
  },
  ctx: { usuarioId: string; ipOrigen?: string | null },
) {
  return prisma.$transaction(async (tx) => {
    const sesion = await obtenerSesionAbiertaOrThrow(tx);

    // Recalcular exactamente desde los movimientos activos de la jornada (doble verificación contable)
    const movimientosActivos = await tx.movimientoCaja.findMany({
      where: {
        sesionCajaId: sesion.id,
        estado: EstadoOperacion.ACTIVA,
      },
    });

    let totalEntradasEfectivo = new Decimal(0);
    let totalSalidasEfectivo = new Decimal(0);
    let totalEntradasTransferencia = new Decimal(0);
    let totalSalidasTransferencia = new Decimal(0);

    for (const m of movimientosActivos) {
      if (m.naturaleza === NaturalezaMovimientoCaja.AJUSTE_DESCUADRE) continue;
      const monto = toDecimal(m.monto);
      if (m.medioPago === MedioPago.EFECTIVO) {
        if (m.tipo === TipoMovimientoCaja.INGRESO) {
          totalEntradasEfectivo = totalEntradasEfectivo.plus(monto);
        } else {
          totalSalidasEfectivo = totalSalidasEfectivo.plus(monto);
        }
      } else {
        if (m.tipo === TipoMovimientoCaja.INGRESO) {
          totalEntradasTransferencia = totalEntradasTransferencia.plus(monto);
        } else {
          totalSalidasTransferencia = totalSalidasTransferencia.plus(monto);
        }
      }
    }

    const saldoInicialEfec = toDecimal(sesion.saldoInicialEfectivo);
    const saldoInicialTransf = toDecimal(sesion.saldoInicialTransferencia);

    const saldoEsperadoEfectivo = saldoInicialEfec
      .plus(totalEntradasEfectivo)
      .minus(totalSalidasEfectivo);
    const saldoEsperadoTransferencia = saldoInicialTransf
      .plus(totalEntradasTransferencia)
      .minus(totalSalidasTransferencia);

    const saldoRealEfectivo = toDecimal(input.saldoRealEfectivo).toDecimalPlaces(
      2,
      Decimal.ROUND_HALF_UP,
    );
    const saldoRealTransferencia = toDecimal(input.saldoRealTransferencia).toDecimalPlaces(
      2,
      Decimal.ROUND_HALF_UP,
    );

    const diferenciaEfectivo = saldoRealEfectivo.minus(saldoEsperadoEfectivo);
    const diferenciaTransferencia = saldoRealTransferencia.minus(saldoEsperadoTransferencia);

    const hayDescuadre = !diferenciaEfectivo.eq(0) || !diferenciaTransferencia.eq(0);
    const obsLimpia = input.observacionesCierre?.trim() || '';

    if (hayDescuadre && obsLimpia.length < 5) {
      throw new AppError(
        `Existe diferencia en el arqueo (Efectivo: $${round2(diferenciaEfectivo)}, Transferencias: $${round2(diferenciaTransferencia)}). Debe ingresar una observación explicativa obligatoria (mínimo 5 caracteres).`,
        422,
        'CLOSING_DIFF_OBSERVATION_REQUIRED',
        {
          diferenciaEfectivo: diferenciaEfectivo.toNumber(),
          diferenciaTransferencia: diferenciaTransferencia.toNumber(),
        },
      );
    }

    const consecutivoCierre = await generarSiguienteConsecutivo(tx, 'CIERRE_CAJA');

    // Spec §17.2.1: generar registros auditados de ajuste por sobrante o faltante sin borrar la diferencia del acta CC
    if (!diferenciaEfectivo.eq(0)) {
      const esSobrante = diferenciaEfectivo.gt(0);
      await tx.movimientoCaja.create({
        data: {
          sesionCajaId: sesion.id,
          fechaOperativa: sesion.fechaOperativa,
          tipo: esSobrante ? TipoMovimientoCaja.INGRESO : TipoMovimientoCaja.EGRESO,
          naturaleza: NaturalezaMovimientoCaja.AJUSTE_DESCUADRE,
          categoria: esSobrante
            ? 'Ajuste por Sobrante de Caja'
            : 'Ajuste por Faltante de Caja',
          medioPago: MedioPago.EFECTIVO,
          monto: round2(diferenciaEfectivo.abs()),
          origenTipo: 'CIERRE_CAJA',
          origenId: sesion.id,
          estado: EstadoOperacion.ACTIVA,
          observaciones: `Ajuste automático en cierre ${consecutivoCierre} (Efectivo): ${obsLimpia}`,
          usuarioId: ctx.usuarioId,
        },
      });
    }

    if (!diferenciaTransferencia.eq(0)) {
      const esSobrante = diferenciaTransferencia.gt(0);
      await tx.movimientoCaja.create({
        data: {
          sesionCajaId: sesion.id,
          fechaOperativa: sesion.fechaOperativa,
          tipo: esSobrante ? TipoMovimientoCaja.INGRESO : TipoMovimientoCaja.EGRESO,
          naturaleza: NaturalezaMovimientoCaja.AJUSTE_DESCUADRE,
          categoria: esSobrante
            ? 'Ajuste por Sobrante de Caja'
            : 'Ajuste por Faltante de Caja',
          medioPago: MedioPago.TRANSFERENCIA,
          monto: round2(diferenciaTransferencia.abs()),
          origenTipo: 'CIERRE_CAJA',
          origenId: sesion.id,
          estado: EstadoOperacion.ACTIVA,
          observaciones: `Ajuste automático en cierre ${consecutivoCierre} (Transferencias): ${obsLimpia}`,
          usuarioId: ctx.usuarioId,
        },
      });
    }

    const cerrada = await tx.sesionCaja.update({
      where: { id: sesion.id },
      data: {
        consecutivoCierre,
        estado: EstadoSesionCaja.CERRADA,
        totalEntradasEfectivo: round2(totalEntradasEfectivo),
        totalSalidasEfectivo: round2(totalSalidasEfectivo),
        saldoEsperadoEfectivo: round2(saldoEsperadoEfectivo),
        saldoRealEfectivo: round2(saldoRealEfectivo),
        diferenciaEfectivo: round2(diferenciaEfectivo),
        totalEntradasTransferencia: round2(totalEntradasTransferencia),
        totalSalidasTransferencia: round2(totalSalidasTransferencia),
        saldoEsperadoTransferencia: round2(saldoEsperadoTransferencia),
        saldoRealTransferencia: round2(saldoRealTransferencia),
        diferenciaTransferencia: round2(diferenciaTransferencia),
        observacionesCierre: obsLimpia || null,
        fechaCierre: new Date(),
        cerradaPorId: ctx.usuarioId,
      },
      include: {
        abiertaPor: { select: { id: true, username: true, nombre: true } },
        cerradaPor: { select: { id: true, username: true, nombre: true } },
      },
    });

    const serialAntes = serializarSesionCaja(sesion);
    const serialDespues = serializarSesionCaja(cerrada);

    await registrarAuditoria(tx, {
      usuarioId: ctx.usuarioId,
      entidad: 'SesionCaja',
      entidadId: sesion.id,
      accion: AccionAuditoria.CERRAR_CAJA,
      valorAnterior: serialAntes,
      valorNuevo: serialDespues,
      motivo: obsLimpia || `Cierre formal de jornada ${consecutivoCierre}`,
      ipOrigen: ctx.ipOrigen,
    });

    return serialDespues;
  });
}

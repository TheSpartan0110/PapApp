import {
  AccionAuditoria,
  EstadoOperacion,
  Merma,
  MotivoMerma,
  MovimientoInventario,
  Prisma,
  PrismaClient,
  Producto,
  TipoMovimientoInventario,
} from '@prisma/client';
import { Decimal } from 'decimal.js';
import crypto from 'node:crypto';
import { decimalToNumber, round2, toDecimal } from '../../utils/decimal.js';
import { AppError, NotFoundError } from '../../utils/errors.js';
import { registrarAuditoria } from '../auditoria/auditoria.service.js';

export type DbClient = Prisma.TransactionClient | PrismaClient;

export function serializarMovimientoInventario(
  m: MovimientoInventario & {
    producto?: { id: string; nombre: string; variedad: string; pesoBultoKg: Prisma.Decimal } | null;
    usuario?: { id: string; username: string; nombre: string } | null;
  },
) {
  return {
    id: m.id,
    fecha: m.fecha,
    productoId: m.productoId,
    producto: m.producto
      ? {
          id: m.producto.id,
          nombre: m.producto.nombre,
          variedad: m.producto.variedad,
          pesoBultoKg: decimalToNumber(m.producto.pesoBultoKg),
        }
      : null,
    tipo: m.tipo,
    cantidadBultos: decimalToNumber(m.cantidadBultos),
    stockAnterior: decimalToNumber(m.stockAnterior),
    stockResultante: decimalToNumber(m.stockResultante),
    costoUnitarioMovimiento: decimalToNumber(m.costoUnitarioMovimiento),
    costoPromedioResultante: decimalToNumber(m.costoPromedioResultante),
    origenTipo: m.origenTipo,
    origenId: m.origenId,
    observaciones: m.observaciones,
    usuarioId: m.usuarioId,
    usuario: m.usuario ?? null,
  };
}

export function serializarMerma(
  m: Merma & {
    producto?: { id: string; nombre: string; variedad: string } | null;
    usuario?: { id: string; username: string; nombre: string } | null;
  },
) {
  return {
    id: m.id,
    fecha: m.fecha,
    productoId: m.productoId,
    producto: m.producto ?? null,
    cantidadBultos: decimalToNumber(m.cantidadBultos),
    costoUnitarioHistorico: decimalToNumber(m.costoUnitarioHistorico),
    costoTotalMerma: decimalToNumber(m.costoTotalMerma),
    motivo: m.motivo,
    estado: m.estado,
    observaciones: m.observaciones,
    usuarioId: m.usuarioId,
    usuario: m.usuario ?? null,
  };
}

/**
 * Bloquea a nivel de fila (SELECT ... FOR UPDATE) todos los productos involucrados
 * ordenados alfabéticamente por UUID para prevenir interbloqueos (deadlocks).
 */
export async function bloquearProductosPorIds(
  tx: DbClient,
  productoIds: string[],
): Promise<Map<string, Producto>> {
  const unicosOrdenados = Array.from(new Set(productoIds)).sort();
  if (unicosOrdenados.length === 0) {
    return new Map();
  }

  await tx.$queryRaw(
    Prisma.sql`SELECT "id" FROM "productos" WHERE "id" IN (${Prisma.join(
      unicosOrdenados.map((id) => Prisma.sql`${id}::uuid`),
    )}) ORDER BY "id" ASC FOR UPDATE`,
  );

  const productos = await tx.producto.findMany({
    where: { id: { in: unicosOrdenados } },
  });

  const mapa = new Map<string, Producto>();
  for (const p of productos) {
    mapa.set(p.id, p);
  }

  for (const id of unicosOrdenados) {
    if (!mapa.has(id)) {
      throw new NotFoundError(`El producto con ID ${id} no existe.`);
    }
  }

  return mapa;
}

/**
 * Aplica una entrada física a inventario recalculando el Costo Promedio Ponderado Móvil (Spec §18.1)
 * y registrando la línea inmutable en Kardex (MovimientoInventario).
 */
export async function aplicarEntradaInventario(
  tx: DbClient,
  input: {
    productoId: string;
    tipo:
      | typeof TipoMovimientoInventario.COMPRA
      | typeof TipoMovimientoInventario.CLASIFICACION_ENTRADA
      | typeof TipoMovimientoInventario.DEVOLUCION_VENTA
      | typeof TipoMovimientoInventario.AJUSTE_POSITIVO;
    cantidadBultos: Decimal.Value;
    costoUnitario: Decimal.Value;
    origenTipo: string;
    origenId: string;
    usuarioId: string;
    observaciones?: string | null;
  },
): Promise<{ productoActualizado: Producto; movimiento: MovimientoInventario }> {
  const producto = await tx.producto.findUnique({ where: { id: input.productoId } });
  if (!producto) {
    throw new NotFoundError('Producto no encontrado al aplicar entrada de inventario.');
  }

  const cantidad = toDecimal(input.cantidadBultos).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
  const costoEntrada = toDecimal(input.costoUnitario).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);

  if (cantidad.lte(0)) {
    throw new AppError('La cantidad de entrada a inventario debe ser mayor a 0.', 422, 'INVALID_STOCK_QTY');
  }
  if (costoEntrada.lt(0)) {
    throw new AppError('El costo unitario de entrada no puede ser negativo.', 422, 'INVALID_UNIT_COST');
  }

  const stockAnterior = toDecimal(producto.stockBultos);
  const costoAnterior = toDecimal(producto.costoPromedio);

  const valorExistente = stockAnterior.mul(costoAnterior);
  const valorNuevaEntrada = cantidad.mul(costoEntrada);
  const stockResultante = stockAnterior.plus(cantidad);

  const costoPromedioResultante = stockAnterior.eq(0)
    ? costoEntrada
    : valorExistente
        .plus(valorNuevaEntrada)
        .div(stockResultante)
        .toDecimalPlaces(2, Decimal.ROUND_HALF_UP);

  const productoActualizado = await tx.producto.update({
    where: { id: producto.id },
    data: {
      stockBultos: round2(stockResultante),
      costoPromedio: round2(costoPromedioResultante),
    },
  });

  const movimiento = await tx.movimientoInventario.create({
    data: {
      productoId: producto.id,
      tipo: input.tipo,
      cantidadBultos: round2(cantidad),
      stockAnterior: round2(stockAnterior),
      stockResultante: round2(stockResultante),
      costoUnitarioMovimiento: round2(costoEntrada),
      costoPromedioResultante: round2(costoPromedioResultante),
      origenTipo: input.origenTipo,
      origenId: input.origenId,
      observaciones: input.observaciones?.trim() || null,
      usuarioId: input.usuarioId,
    },
  });

  return { productoActualizado, movimiento };
}

/**
 * Aplica una salida física de inventario impidiendo estrictamente existencias negativas (Spec §8)
 * y conservando el costo promedio ponderado vigente en los bultos restantes.
 */
export async function aplicarSalidaInventario(
  tx: DbClient,
  input: {
    productoId: string;
    tipo:
      | typeof TipoMovimientoInventario.VENTA
      | typeof TipoMovimientoInventario.CLASIFICACION_SALIDA
      | typeof TipoMovimientoInventario.MERMA
      | typeof TipoMovimientoInventario.AJUSTE_NEGATIVO;
    cantidadBultos: Decimal.Value;
    origenTipo: string;
    origenId: string;
    usuarioId: string;
    observaciones?: string | null;
  },
): Promise<{
  productoActualizado: Producto;
  movimiento: MovimientoInventario;
  costoUnitarioSalida: Decimal;
}> {
  const producto = await tx.producto.findUnique({ where: { id: input.productoId } });
  if (!producto) {
    throw new NotFoundError('Producto no encontrado al aplicar salida de inventario.');
  }

  const cantidad = toDecimal(input.cantidadBultos).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
  if (cantidad.lte(0)) {
    throw new AppError('La cantidad de salida de inventario debe ser mayor a 0.', 422, 'INVALID_STOCK_QTY');
  }

  const stockAnterior = toDecimal(producto.stockBultos);
  if (stockAnterior.lt(cantidad)) {
    throw new AppError(
      `Stock insuficiente en "${producto.nombre}": disponible ${round2(stockAnterior)} bultos, solicitado ${round2(cantidad)} bultos.`,
      422,
      'INSUFFICIENT_STOCK',
      {
        productoId: producto.id,
        productoNombre: producto.nombre,
        disponibleBultos: stockAnterior.toNumber(),
        solicitadoBultos: cantidad.toNumber(),
      },
    );
  }

  const costoVigente = toDecimal(producto.costoPromedio);
  const stockResultante = stockAnterior.minus(cantidad);

  const productoActualizado = await tx.producto.update({
    where: { id: producto.id },
    data: {
      stockBultos: round2(stockResultante),
    },
  });

  const movimiento = await tx.movimientoInventario.create({
    data: {
      productoId: producto.id,
      tipo: input.tipo,
      cantidadBultos: round2(cantidad),
      stockAnterior: round2(stockAnterior),
      stockResultante: round2(stockResultante),
      costoUnitarioMovimiento: round2(costoVigente),
      costoPromedioResultante: round2(costoVigente),
      origenTipo: input.origenTipo,
      origenId: input.origenId,
      observaciones: input.observaciones?.trim() || null,
      usuarioId: input.usuarioId,
    },
  });

  return { productoActualizado, movimiento, costoUnitarioSalida: costoVigente };
}

export async function registrarMerma(
  prisma: PrismaClient,
  input: {
    productoId: string;
    cantidadBultos: number;
    motivo: MotivoMerma;
    observaciones?: string | null;
  },
  ctx: { usuarioId: string; ipOrigen?: string | null },
) {
  return prisma.$transaction(async (tx) => {
    const mapa = await bloquearProductosPorIds(tx, [input.productoId]);
    const producto = mapa.get(input.productoId)!;

    if (!producto.activo) {
      throw new AppError(
        `El producto "${producto.nombre}" está inactivo y no admite registros de merma.`,
        422,
        'INACTIVE_PRODUCT',
      );
    }

    const mermaId = crypto.randomUUID();
    const cantidad = toDecimal(input.cantidadBultos).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
    const tipoMov =
      input.motivo === MotivoMerma.AJUSTE_AUTORIZADO
        ? TipoMovimientoInventario.AJUSTE_NEGATIVO
        : TipoMovimientoInventario.MERMA;

    const { costoUnitarioSalida } = await aplicarSalidaInventario(tx, {
      productoId: producto.id,
      tipo: tipoMov,
      cantidadBultos: cantidad,
      origenTipo: 'MERMA',
      origenId: mermaId,
      usuarioId: ctx.usuarioId,
      observaciones: input.observaciones || `Merma (${input.motivo})`,
    });

    const costoTotalMerma = cantidad
      .mul(costoUnitarioSalida)
      .toDecimalPlaces(2, Decimal.ROUND_HALF_UP);

    const creada = await tx.merma.create({
      data: {
        id: mermaId,
        productoId: producto.id,
        cantidadBultos: round2(cantidad),
        costoUnitarioHistorico: round2(costoUnitarioSalida),
        costoTotalMerma: round2(costoTotalMerma),
        motivo: input.motivo,
        observaciones: input.observaciones?.trim() || null,
        usuarioId: ctx.usuarioId,
      },
      include: {
        producto: { select: { id: true, nombre: true, variedad: true } },
        usuario: { select: { id: true, username: true, nombre: true } },
      },
    });

    const serializada = serializarMerma(creada);

    await registrarAuditoria(tx, {
      usuarioId: ctx.usuarioId,
      entidad: 'Merma',
      entidadId: creada.id,
      accion: AccionAuditoria.CREAR,
      valorNuevo: serializada,
      motivo: input.observaciones?.trim() || `Registro de merma: ${input.motivo}`,
      ipOrigen: ctx.ipOrigen,
    });

    return serializada;
  });
}

export async function registrarAjustePositivo(
  prisma: PrismaClient,
  input: {
    productoId: string;
    cantidadBultos: number;
    costoUnitario: number;
    motivo: string;
  },
  ctx: { usuarioId: string; ipOrigen?: string | null },
) {
  return prisma.$transaction(async (tx) => {
    const mapa = await bloquearProductosPorIds(tx, [input.productoId]);
    const producto = mapa.get(input.productoId)!;

    if (!producto.activo) {
      throw new AppError(
        `El producto "${producto.nombre}" está inactivo y no admite ajustes de entrada.`,
        422,
        'INACTIVE_PRODUCT',
      );
    }

    const ajusteId = crypto.randomUUID();
    const { movimiento } = await aplicarEntradaInventario(tx, {
      productoId: producto.id,
      tipo: TipoMovimientoInventario.AJUSTE_POSITIVO,
      cantidadBultos: input.cantidadBultos,
      costoUnitario: input.costoUnitario,
      origenTipo: 'AJUSTE_POSITIVO',
      origenId: ajusteId,
      usuarioId: ctx.usuarioId,
      observaciones: input.motivo,
    });

    const conRelaciones = await tx.movimientoInventario.findUniqueOrThrow({
      where: { id: movimiento.id },
      include: {
        producto: { select: { id: true, nombre: true, variedad: true, pesoBultoKg: true } },
        usuario: { select: { id: true, username: true, nombre: true } },
      },
    });

    const serializado = serializarMovimientoInventario(conRelaciones);

    await registrarAuditoria(tx, {
      usuarioId: ctx.usuarioId,
      entidad: 'MovimientoInventario',
      entidadId: movimiento.id,
      accion: AccionAuditoria.CREAR,
      valorNuevo: serializado,
      motivo: input.motivo.trim(),
      ipOrigen: ctx.ipOrigen,
    });

    return serializado;
  });
}

/**
 * Reversa en Kardex una entrada previa (ej. Compra, Clasificación destino o Devolución)
 * validando que el stock restante no sea negativo y que el valor remanente no sea < 0 (Spec v1.4 §21.2).
 */
export async function reversarEntradaInventarioPorAnulacion(
  tx: DbClient,
  input: {
    productoId: string;
    cantidadBultos: Decimal.Value;
    costoUnitarioOriginal: Decimal.Value;
    origenTipo: string;
    origenId: string;
    usuarioId: string;
    observaciones: string;
  },
): Promise<{ productoActualizado: Producto; movimiento: MovimientoInventario }> {
  const producto = await tx.producto.findUnique({ where: { id: input.productoId } });
  if (!producto) {
    throw new NotFoundError('Producto no encontrado al reversar entrada de inventario.');
  }

  const cantidad = toDecimal(input.cantidadBultos).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
  const costoOrig = toDecimal(input.costoUnitarioOriginal).toDecimalPlaces(
    2,
    Decimal.ROUND_HALF_UP,
  );
  const stockAnterior = toDecimal(producto.stockBultos);
  const costoAnterior = toDecimal(producto.costoPromedio);

  if (stockAnterior.lt(cantidad)) {
    const faltante = cantidad.minus(stockAnterior);
    throw new AppError(
      `No se puede anular: el stock actual de "${producto.nombre}" (${round2(stockAnterior)} bultos) es insuficiente para retirar ${round2(cantidad)} bultos (faltan ${round2(faltante)} bultos ya consumidos o vendidos).`,
      422,
      'INSUFFICIENT_STOCK',
      {
        productoId: producto.id,
        disponibleBultos: stockAnterior.toNumber(),
        requeridoBultos: cantidad.toNumber(),
        faltanteBultos: faltante.toNumber(),
      },
    );
  }

  const stockResultante = stockAnterior.minus(cantidad);
  let costoPromedioResultante: Decimal;

  if (stockResultante.eq(0)) {
    // Spec §21.2.4: si el stock queda en 0, conserva el costo promedio como última referencia
    costoPromedioResultante = costoAnterior;
  } else {
    const valorActual = stockAnterior.mul(costoAnterior);
    const valorEntradaOriginal = cantidad.mul(costoOrig);
    const valorRemanente = valorActual.minus(valorEntradaOriginal);

    if (valorRemanente.lt(0)) {
      throw new AppError(
        `Anulación bloqueada en "${producto.nombre}": debido a movimientos posteriores con variación de costo, el valor contable remanente resultaría negativo ($${round2(valorRemanente)}). Utilice un ajuste autorizado de inventario.`,
        422,
        'NEGATIVE_INVENTORY_VALUE_ON_ANNULMENT',
      );
    }

    costoPromedioResultante = valorRemanente
      .div(stockResultante)
      .toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
  }

  const productoActualizado = await tx.producto.update({
    where: { id: producto.id },
    data: {
      stockBultos: round2(stockResultante),
      costoPromedio: round2(costoPromedioResultante),
    },
  });

  const movimiento = await tx.movimientoInventario.create({
    data: {
      productoId: producto.id,
      tipo: TipoMovimientoInventario.REVERSION_ANULACION,
      cantidadBultos: round2(cantidad),
      stockAnterior: round2(stockAnterior),
      stockResultante: round2(stockResultante),
      costoUnitarioMovimiento: round2(costoOrig),
      costoPromedioResultante: round2(costoPromedioResultante),
      origenTipo: input.origenTipo,
      origenId: input.origenId,
      observaciones: input.observaciones.trim(),
      usuarioId: input.usuarioId,
    },
  });

  return { productoActualizado, movimiento };
}

/**
 * Reingresa bultos al Kardex al anular una salida previa (Venta, Clasificación origen o Merma)
 * restaurando su costo histórico original y recalculando el promedio ponderado.
 */
export async function reversarSalidaInventarioPorAnulacion(
  tx: DbClient,
  input: {
    productoId: string;
    cantidadBultos: Decimal.Value;
    costoUnitarioHistoricoSalida: Decimal.Value;
    origenTipo: string;
    origenId: string;
    usuarioId: string;
    observaciones: string;
  },
): Promise<{ productoActualizado: Producto; movimiento: MovimientoInventario }> {
  const producto = await tx.producto.findUnique({ where: { id: input.productoId } });
  if (!producto) {
    throw new NotFoundError('Producto no encontrado al reversar salida de inventario.');
  }

  const cantidad = toDecimal(input.cantidadBultos).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
  const costoHist = toDecimal(input.costoUnitarioHistoricoSalida).toDecimalPlaces(
    2,
    Decimal.ROUND_HALF_UP,
  );
  const stockAnterior = toDecimal(producto.stockBultos);
  const costoAnterior = toDecimal(producto.costoPromedio);

  const valorExistente = stockAnterior.mul(costoAnterior);
  const valorReingreso = cantidad.mul(costoHist);
  const stockResultante = stockAnterior.plus(cantidad);

  const costoPromedioResultante = stockAnterior.eq(0)
    ? costoHist
    : valorExistente
        .plus(valorReingreso)
        .div(stockResultante)
        .toDecimalPlaces(2, Decimal.ROUND_HALF_UP);

  const productoActualizado = await tx.producto.update({
    where: { id: producto.id },
    data: {
      stockBultos: round2(stockResultante),
      costoPromedio: round2(costoPromedioResultante),
    },
  });

  const movimiento = await tx.movimientoInventario.create({
    data: {
      productoId: producto.id,
      tipo: TipoMovimientoInventario.REVERSION_ANULACION,
      cantidadBultos: round2(cantidad),
      stockAnterior: round2(stockAnterior),
      stockResultante: round2(stockResultante),
      costoUnitarioMovimiento: round2(costoHist),
      costoPromedioResultante: round2(costoPromedioResultante),
      origenTipo: input.origenTipo,
      origenId: input.origenId,
      observaciones: input.observaciones.trim(),
      usuarioId: input.usuarioId,
    },
  });

  return { productoActualizado, movimiento };
}

export async function anularMerma(
  prisma: PrismaClient,
  mermaId: string,
  motivo: string,
  ctx: { usuarioId: string; ipOrigen?: string | null },
) {
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw(
      Prisma.sql`SELECT "id" FROM "mermas" WHERE "id" = ${mermaId}::uuid FOR UPDATE`,
    );

    const mermaAntes = await tx.merma.findUnique({
      where: { id: mermaId },
      include: {
        producto: { select: { id: true, nombre: true, variedad: true } },
        usuario: { select: { id: true, username: true, nombre: true } },
      },
    });

    if (!mermaAntes) {
      throw new NotFoundError('Merma no encontrada.');
    }
    if (mermaAntes.estado === EstadoOperacion.ANULADA) {
      throw new AppError('Esta merma ya fue anulada previamente.', 422, 'ALREADY_ANNULLED');
    }

    await bloquearProductosPorIds(tx, [mermaAntes.productoId]);

    await reversarSalidaInventarioPorAnulacion(tx, {
      productoId: mermaAntes.productoId,
      cantidadBultos: mermaAntes.cantidadBultos,
      costoUnitarioHistoricoSalida: mermaAntes.costoUnitarioHistorico,
      origenTipo: 'MERMA',
      origenId: mermaAntes.id,
      usuarioId: ctx.usuarioId,
      observaciones: `Reversión por anulación de merma: ${motivo.trim()}`,
    });

    const mermaDespues = await tx.merma.update({
      where: { id: mermaId },
      data: {
        estado: EstadoOperacion.ANULADA,
        observaciones: mermaAntes.observaciones
          ? `${mermaAntes.observaciones} | ANULADA: ${motivo.trim()}`
          : `ANULADA: ${motivo.trim()}`,
      },
      include: {
        producto: { select: { id: true, nombre: true, variedad: true } },
        usuario: { select: { id: true, username: true, nombre: true } },
      },
    });

    const serialAntes = serializarMerma(mermaAntes);
    const serialDespues = serializarMerma(mermaDespues);

    await registrarAuditoria(tx, {
      usuarioId: ctx.usuarioId,
      entidad: 'Merma',
      entidadId: mermaId,
      accion: AccionAuditoria.ANULAR,
      valorAnterior: serialAntes,
      valorNuevo: serialDespues,
      motivo: motivo.trim(),
      ipOrigen: ctx.ipOrigen,
    });

    return serialDespues;
  });
}

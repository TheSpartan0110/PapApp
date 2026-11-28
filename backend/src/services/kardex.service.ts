import type { Prisma, TipoMovimientoKardex } from '@prisma/client';
import { AppError } from '../plugins/errorHandler.js';
import { D, roundBultos, roundMoney } from '../utils/decimal.js';

export interface ProductoBloqueado {
  id: number;
  codigo: string;
  nombre: string;
  stockBultos: string;
}

export async function bloquearProductosOrdenados(
  tx: Prisma.TransactionClient,
  productoIds: number[]
): Promise<Map<number, ProductoBloqueado>> {
  const uniqueIds = Array.from(new Set(productoIds)).sort((a, b) => a - b);
  const map = new Map<number, ProductoBloqueado>();
  if (uniqueIds.length === 0) return map;

  const rows = await tx.$queryRawUnsafe<
    Array<{ id: number; codigo: string; nombre: string; stock_bultos: string }>
  >(
    `SELECT id, codigo, nombre, stock_bultos::text FROM productos WHERE id = ANY($1::int[]) ORDER BY id ASC FOR UPDATE`,
    uniqueIds
  );

  for (const r of rows) {
    map.set(r.id, {
      id: r.id,
      codigo: r.codigo,
      nombre: r.nombre,
      stockBultos: r.stock_bultos,
    });
  }

  for (const id of uniqueIds) {
    if (!map.has(id)) {
      throw new AppError(`Producto ID ${id} no encontrado`, 404, 'PRODUCT_NOT_FOUND');
    }
  }
  return map;
}

export function validarStockEnBloque(
  bloqueados: Map<number, ProductoBloqueado>,
  requeridosPorProducto: Map<number, ReturnType<typeof D>>
) {
  const faltantes: Array<{
    productoId: number;
    codigo: string;
    nombre: string;
    disponible: string;
    requerido: string;
    faltante: string;
  }> = [];

  for (const [productoId, req] of requeridosPorProducto.entries()) {
    const prod = bloqueados.get(productoId);
    if (!prod) continue;
    const disp = D(prod.stockBultos);
    if (disp.lt(req)) {
      faltantes.push({
        productoId,
        codigo: prod.codigo,
        nombre: prod.nombre,
        disponible: disp.toFixed(2),
        requerido: req.toFixed(2),
        faltante: roundBultos(req.minus(disp)).toFixed(2),
      });
    }
  }

  if (faltantes.length > 0) {
    const resumen = faltantes
      .map((f) => `${f.nombre} (disp: ${f.disponible}, req: ${f.requerido}, faltan: ${f.faltante})`)
      .join('; ');
    throw new AppError(
      `Faltan bultos en inventario para completar la operación: ${resumen}`,
      400,
      'INSUFFICIENT_STOCK_BATCH',
      { faltantes }
    );
  }
}

export interface AplicarKardexInput {
  fechaOperativa: Date;
  productoId: number;
  tipo: TipoMovimientoKardex;
  deltaBultos: string | number;
  nuevoValorUnitario?: string | number | null;
  entidadOrigen: string;
  entidadOrigenId: number;
  consecutivoRef?: string | null;
  usuarioId: number;
}

export async function aplicarMovimientoInventario(
  tx: Prisma.TransactionClient,
  input: AplicarKardexInput
) {
  const prod = await tx.producto.findUniqueOrThrow({
    where: { id: input.productoId },
  });
  const stockActual = D(prod.stockBultos);
  const delta = roundBultos(input.deltaBultos);
  const nuevoStock = roundBultos(stockActual.plus(delta));

  if (nuevoStock.lt(0)) {
    throw new AppError(
      `Stock insuficiente para "${prod.nombre}" (${prod.codigo}). Disponible: ${stockActual.toFixed(2)} bultos, requerido: ${delta.abs().toFixed(2)} bultos.`,
      400,
      'INSUFFICIENT_STOCK',
      {
        productoId: prod.id,
        codigo: prod.codigo,
        nombre: prod.nombre,
        disponible: stockActual.toFixed(2),
        faltante: nuevoStock.abs().toFixed(2),
      }
    );
  }

  const dataUpdate: Prisma.ProductoUpdateInput = {
    stockBultos: nuevoStock.toFixed(2),
  };
  if (input.nuevoValorUnitario !== undefined && input.nuevoValorUnitario !== null) {
    dataUpdate.valorUnitarioVigente = roundMoney(input.nuevoValorUnitario).toFixed(2);
  }

  await tx.producto.update({
    where: { id: prod.id },
    data: dataUpdate,
  });

  await tx.movimientoInventario.create({
    data: {
      fechaOperativa: input.fechaOperativa,
      productoId: prod.id,
      tipo: input.tipo,
      deltaBultos: delta.toFixed(2),
      saldoResultante: nuevoStock.toFixed(2),
      valorUnitario:
        input.nuevoValorUnitario !== undefined && input.nuevoValorUnitario !== null
          ? roundMoney(input.nuevoValorUnitario).toFixed(2)
          : null,
      entidadOrigen: input.entidadOrigen,
      entidadOrigenId: input.entidadOrigenId,
      consecutivoRef: input.consecutivoRef ?? null,
      usuarioId: input.usuarioId,
    },
  });

  return { stockAntes: stockActual.toFixed(2), stockDespues: nuevoStock.toFixed(2) };
}

/**
 * Reconstruye existencias exactas por producto al cierre de una fechaOperativa específica
 * sumando el Kardex inmutable hasta esa fecha (<= fechaOperativa).
 * Garantiza exactitud del Cuadre Físico de Bultos incluso al reabrir días pasados.
 */
export async function obtenerStockHistoricoEnFecha(
  tx: Prisma.TransactionClient,
  fechaOperativa: Date
): Promise<Map<number, ReturnType<typeof D>>> {
  const agg = await tx.movimientoInventario.groupBy({
    by: ['productoId'],
    where: { fechaOperativa: { lte: fechaOperativa } },
    _sum: { deltaBultos: true },
  });

  const map = new Map<number, ReturnType<typeof D>>();
  for (const row of agg) {
    const sum = roundBultos(row._sum.deltaBultos ?? 0);
    if (sum.gt(0)) {
      map.set(row.productoId, sum);
    }
  }
  return map;
}

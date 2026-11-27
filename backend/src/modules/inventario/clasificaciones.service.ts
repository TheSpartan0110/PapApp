import {
  AccionAuditoria,
  ClasificacionInventario,
  DetalleClasificacion,
  EstadoOperacion,
  Prisma,
  PrismaClient,
  TipoMovimientoInventario,
} from '@prisma/client';
import { Decimal } from 'decimal.js';
import { decimalToNumber, round2, toDecimal } from '../../utils/decimal.js';
import { AppError, NotFoundError } from '../../utils/errors.js';
import { registrarAuditoria } from '../auditoria/auditoria.service.js';
import { generarSiguienteConsecutivo } from '../configuracion/configuracion.service.js';
import {
  aplicarEntradaInventario,
  aplicarSalidaInventario,
  bloquearProductosPorIds,
  reversarEntradaInventarioPorAnulacion,
  reversarSalidaInventarioPorAnulacion,
} from './inventario.service.js';

export function serializarClasificacion(
  c: ClasificacionInventario & {
    productoOrigen?: { id: string; nombre: string; variedad: string; tipo: string } | null;
    usuario?: { id: string; username: string; nombre: string } | null;
    detalles?: Array<
      DetalleClasificacion & {
        productoDestino?: { id: string; nombre: string; variedad: string; tipo: string } | null;
      }
    >;
  },
) {
  return {
    id: c.id,
    consecutivo: c.consecutivo,
    fecha: c.fecha,
    productoOrigenId: c.productoOrigenId,
    productoOrigen: c.productoOrigen ?? null,
    cantidadOrigenBultos: decimalToNumber(c.cantidadOrigenBultos),
    costoUnitarioOrigen: decimalToNumber(c.costoUnitarioOrigen),
    costoTotalOrigen: decimalToNumber(c.costoTotalOrigen),
    cantidadPerdidaBultos: decimalToNumber(c.cantidadPerdidaBultos),
    gastoMermaRemanente: decimalToNumber(c.gastoMermaRemanente),
    estado: c.estado,
    observaciones: c.observaciones,
    usuarioId: c.usuarioId,
    usuario: c.usuario ?? null,
    detalles: (c.detalles ?? []).map((d) => ({
      id: d.id,
      productoDestinoId: d.productoDestinoId,
      productoDestino: d.productoDestino ?? null,
      esPrincipal: d.esPrincipal,
      cantidadBultos: decimalToNumber(d.cantidadBultos),
      costoUnitarioResultante: decimalToNumber(d.costoUnitarioResultante),
      costoTotalAsignado: decimalToNumber(d.costoTotalAsignado),
    })),
  };
}

/**
 * Registra una Clasificación de Inventario cumpliendo estrictamente:
 * - Balance de masa físico exacto (Spec §9.2)
 * - Valoración de subproductos <= Valor origen (Spec §9.3)
 * - Absorción de merma y remanente en el Producto Principal (o gasto remanente si no hay principal)
 */
export async function registrarClasificacionInventario(
  prisma: PrismaClient,
  input: {
    productoOrigenId: string;
    cantidadOrigenBultos: number;
    cantidadPerdidaBultos: number;
    detalles: Array<{
      productoDestinoId: string;
      esPrincipal: boolean;
      cantidadBultos: number;
      costoUnitarioAsignado?: number | null;
    }>;
    observaciones?: string | null;
  },
  ctx: { usuarioId: string; ipOrigen?: string | null },
) {
  // Validar duplicados en destinos y máximo 1 principal antes de abrir transacción
  const destinosSet = new Set<string>();
  let conteoPrincipales = 0;

  for (const det of input.detalles) {
    if (destinosSet.has(det.productoDestinoId)) {
      throw new AppError(
        'No se puede repetir el mismo producto destino en varias líneas de una clasificación.',
        422,
        'DUPLICATE_DESTINATION_PRODUCT',
      );
    }
    destinosSet.add(det.productoDestinoId);
    if (det.esPrincipal) conteoPrincipales += 1;
  }

  if (conteoPrincipales > 1) {
    throw new AppError(
      'Solo puede marcarse un único producto destino como Producto Principal en la clasificación.',
      422,
      'MULTIPLE_PRIMARY_PRODUCTS',
    );
  }

  const cantidadOrigen = toDecimal(input.cantidadOrigenBultos).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
  const cantidadPerdida = toDecimal(input.cantidadPerdidaBultos).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);

  const sumaDestinos = input.detalles.reduce(
    (acc, d) => acc.plus(toDecimal(d.cantidadBultos).toDecimalPlaces(2, Decimal.ROUND_HALF_UP)),
    new Decimal(0),
  );

  const totalBalance = sumaDestinos.plus(cantidadPerdida);
  if (!totalBalance.eq(cantidadOrigen)) {
    throw new AppError(
      `Descuadre de balance de masa: Origen (${round2(cantidadOrigen)} bultos) ≠ Destinos (${round2(sumaDestinos)}) + Pérdida (${round2(cantidadPerdida)}) = ${round2(totalBalance)} bultos.`,
      422,
      'MASS_BALANCE_MISMATCH',
      {
        cantidadOrigen: cantidadOrigen.toNumber(),
        sumaDestinos: sumaDestinos.toNumber(),
        cantidadPerdida: cantidadPerdida.toNumber(),
        diferencia: cantidadOrigen.minus(totalBalance).toNumber(),
      },
    );
  }

  return prisma.$transaction(async (tx) => {
    const todosIds = [input.productoOrigenId, ...input.detalles.map((d) => d.productoDestinoId)];
    const mapaProductos = await bloquearProductosPorIds(tx, todosIds);

    for (const prod of mapaProductos.values()) {
      if (!prod.activo) {
        throw new AppError(
          `El producto "${prod.nombre}" se encuentra inactivo y no puede usarse en clasificación.`,
          422,
          'INACTIVE_PRODUCT',
        );
      }
    }

    const prodOrigen = mapaProductos.get(input.productoOrigenId)!;
    const stockOrigen = toDecimal(prodOrigen.stockBultos);
    if (stockOrigen.lt(cantidadOrigen)) {
      throw new AppError(
        `Stock insuficiente en producto origen "${prodOrigen.nombre}": disponible ${round2(stockOrigen)} bultos, solicitado ${round2(cantidadOrigen)} bultos.`,
        422,
        'INSUFFICIENT_STOCK',
      );
    }

    const costoUnitarioOrigen = toDecimal(prodOrigen.costoPromedio);
    const costoTotalOrigen = cantidadOrigen
      .mul(costoUnitarioOrigen)
      .toDecimalPlaces(2, Decimal.ROUND_HALF_UP);

    // 1. Valoración de subproductos (líneas esPrincipal = false)
    let valorTotalSubproductos = new Decimal(0);
    const lineasCalculadas: Array<{
      productoDestinoId: string;
      esPrincipal: boolean;
      cantidadBultos: Decimal;
      costoUnitarioResultante: Decimal;
      costoTotalAsignado: Decimal;
    }> = [];

    for (const det of input.detalles) {
      if (!det.esPrincipal) {
        const prodDest = mapaProductos.get(det.productoDestinoId)!;
        const bultosSub = toDecimal(det.cantidadBultos).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
        const costoRef =
          det.costoUnitarioAsignado !== null && det.costoUnitarioAsignado !== undefined
            ? toDecimal(det.costoUnitarioAsignado).toDecimalPlaces(2, Decimal.ROUND_HALF_UP)
            : toDecimal(prodDest.costoReferencia ?? 0).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);

        const costoTotalSub = bultosSub.mul(costoRef).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
        valorTotalSubproductos = valorTotalSubproductos.plus(costoTotalSub);

        lineasCalculadas.push({
          productoDestinoId: det.productoDestinoId,
          esPrincipal: false,
          cantidadBultos: bultosSub,
          costoUnitarioResultante: costoRef,
          costoTotalAsignado: costoTotalSub,
        });
      }
    }

    if (valorTotalSubproductos.gt(costoTotalOrigen)) {
      throw new AppError(
        `La valoración total de subproductos ($${round2(valorTotalSubproductos)}) supera el valor total del producto origen ($${round2(costoTotalOrigen)}). Reduzca el costo asignado a los subproductos.`,
        422,
        'SUBPRODUCT_VALUE_EXCEEDS_ORIGIN',
      );
    }

    // 2. Absorción en producto principal o gasto remanente (Spec §9.3.3)
    const remanenteValor = costoTotalOrigen.minus(valorTotalSubproductos);
    let gastoMermaRemanente = new Decimal(0);

    const detPrincipal = input.detalles.find((d) => d.esPrincipal);
    if (detPrincipal) {
      const bultosPrincipal = toDecimal(detPrincipal.cantidadBultos).toDecimalPlaces(
        2,
        Decimal.ROUND_HALF_UP,
      );
      const costoUnitarioPrincipal = remanenteValor
        .div(bultosPrincipal)
        .toDecimalPlaces(2, Decimal.ROUND_HALF_UP);

      lineasCalculadas.unshift({
        productoDestinoId: detPrincipal.productoDestinoId,
        esPrincipal: true,
        cantidadBultos: bultosPrincipal,
        costoUnitarioResultante: costoUnitarioPrincipal,
        costoTotalAsignado: remanenteValor,
      });
    } else if (remanenteValor.gt(0)) {
      gastoMermaRemanente = remanenteValor;
    }

    const consecutivo = await generarSiguienteConsecutivo(tx, 'CLASIFICACION');

    const clasificacion = await tx.clasificacionInventario.create({
      data: {
        consecutivo,
        productoOrigenId: prodOrigen.id,
        cantidadOrigenBultos: round2(cantidadOrigen),
        costoUnitarioOrigen: round2(costoUnitarioOrigen),
        costoTotalOrigen: round2(costoTotalOrigen),
        cantidadPerdidaBultos: round2(cantidadPerdida),
        gastoMermaRemanente: round2(gastoMermaRemanente),
        observaciones: input.observaciones?.trim() || null,
        usuarioId: ctx.usuarioId,
        detalles: {
          create: lineasCalculadas.map((l) => ({
            productoDestinoId: l.productoDestinoId,
            esPrincipal: l.esPrincipal,
            cantidadBultos: round2(l.cantidadBultos),
            costoUnitarioResultante: round2(l.costoUnitarioResultante),
            costoTotalAsignado: round2(l.costoTotalAsignado),
          })),
        },
      },
    });

    // 3. Primero aplicar SALIDA del origen y luego ENTRADAS de destinos
    await aplicarSalidaInventario(tx, {
      productoId: prodOrigen.id,
      tipo: TipoMovimientoInventario.CLASIFICACION_SALIDA,
      cantidadBultos: cantidadOrigen,
      origenTipo: 'CLASIFICACION',
      origenId: clasificacion.id,
      usuarioId: ctx.usuarioId,
      observaciones: `Salida por clasificación ${consecutivo}`,
    });

    for (const linea of lineasCalculadas) {
      await aplicarEntradaInventario(tx, {
        productoId: linea.productoDestinoId,
        tipo: TipoMovimientoInventario.CLASIFICACION_ENTRADA,
        cantidadBultos: linea.cantidadBultos,
        costoUnitario: linea.costoUnitarioResultante,
        origenTipo: 'CLASIFICACION',
        origenId: clasificacion.id,
        usuarioId: ctx.usuarioId,
        observaciones: `Entrada (${linea.esPrincipal ? 'Principal' : 'Subproducto'}) por clasificación ${consecutivo}`,
      });
    }

    const completa = await tx.clasificacionInventario.findUniqueOrThrow({
      where: { id: clasificacion.id },
      include: {
        productoOrigen: { select: { id: true, nombre: true, variedad: true, tipo: true } },
        usuario: { select: { id: true, username: true, nombre: true } },
        detalles: {
          include: {
            productoDestino: { select: { id: true, nombre: true, variedad: true, tipo: true } },
          },
        },
      },
    });

    const serializada = serializarClasificacion(completa);

    await registrarAuditoria(tx, {
      usuarioId: ctx.usuarioId,
      entidad: 'ClasificacionInventario',
      entidadId: clasificacion.id,
      accion: AccionAuditoria.CREAR,
      valorNuevo: serializada,
      motivo: input.observaciones?.trim() || `Clasificación de inventario ${consecutivo}`,
      ipOrigen: ctx.ipOrigen,
    });

    return serializada;
  });
}

export async function anularClasificacionInventario(
  prisma: PrismaClient,
  clasificacionId: string,
  motivo: string,
  ctx: { usuarioId: string; ipOrigen?: string | null },
) {
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw(
      Prisma.sql`SELECT "id" FROM "clasificaciones_inventario" WHERE "id" = ${clasificacionId}::uuid FOR UPDATE`,
    );

    const antes = await tx.clasificacionInventario.findUnique({
      where: { id: clasificacionId },
      include: {
        productoOrigen: { select: { id: true, nombre: true, variedad: true, tipo: true } },
        usuario: { select: { id: true, username: true, nombre: true } },
        detalles: {
          include: {
            productoDestino: { select: { id: true, nombre: true, variedad: true, tipo: true } },
          },
        },
      },
    });

    if (!antes) {
      throw new NotFoundError('Clasificación no encontrada.');
    }
    if (antes.estado === EstadoOperacion.ANULADA) {
      throw new AppError(
        `La clasificación ${antes.consecutivo} ya se encuentra ANULADA.`,
        422,
        'ALREADY_ANNULLED',
      );
    }

    const idsProductos = [
      antes.productoOrigenId,
      ...antes.detalles.map((d) => d.productoDestinoId),
    ];
    await bloquearProductosPorIds(tx, idsProductos);

    // 1. Retirar primero los productos destino generados (valida stock suficiente)
    for (const det of antes.detalles) {
      await reversarEntradaInventarioPorAnulacion(tx, {
        productoId: det.productoDestinoId,
        cantidadBultos: det.cantidadBultos,
        costoUnitarioOriginal: det.costoUnitarioResultante,
        origenTipo: 'CLASIFICACION',
        origenId: antes.id,
        usuarioId: ctx.usuarioId,
        observaciones: `Retiro por anulación de clasificación ${antes.consecutivo}: ${motivo.trim()}`,
      });
    }

    // 2. Restaurar los bultos del producto origen a su costo original
    await reversarSalidaInventarioPorAnulacion(tx, {
      productoId: antes.productoOrigenId,
      cantidadBultos: antes.cantidadOrigenBultos,
      costoUnitarioHistoricoSalida: antes.costoUnitarioOrigen,
      origenTipo: 'CLASIFICACION',
      origenId: antes.id,
      usuarioId: ctx.usuarioId,
      observaciones: `Reingreso de origen por anulación de clasificación ${antes.consecutivo}: ${motivo.trim()}`,
    });

    const despues = await tx.clasificacionInventario.update({
      where: { id: clasificacionId },
      data: {
        estado: EstadoOperacion.ANULADA,
        observaciones: antes.observaciones
          ? `${antes.observaciones} | ANULADA: ${motivo.trim()}`
          : `ANULADA: ${motivo.trim()}`,
      },
      include: {
        productoOrigen: { select: { id: true, nombre: true, variedad: true, tipo: true } },
        usuario: { select: { id: true, username: true, nombre: true } },
        detalles: {
          include: {
            productoDestino: { select: { id: true, nombre: true, variedad: true, tipo: true } },
          },
        },
      },
    });

    const serialAntes = serializarClasificacion(antes);
    const serialDespues = serializarClasificacion(despues);

    await registrarAuditoria(tx, {
      usuarioId: ctx.usuarioId,
      entidad: 'ClasificacionInventario',
      entidadId: clasificacionId,
      accion: AccionAuditoria.ANULAR,
      valorAnterior: serialAntes,
      valorNuevo: serialDespues,
      motivo: motivo.trim(),
      ipOrigen: ctx.ipOrigen,
    });

    return serialDespues;
  });
}

import {
  AccionAuditoria,
  AplicacionPagoProveedor,
  EstadoCompra,
  EstadoOperacion,
  NaturalezaMovimientoCaja,
  PagoProveedor,
  Prisma,
  PrismaClient,
  TipoMovimientoCaja,
} from '@prisma/client';
import { Decimal } from 'decimal.js';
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
import { generarSiguienteConsecutivo } from '../configuracion/configuracion.service.js';
import { serializarProveedor } from '../proveedores/proveedores.routes.js';
import { serializarCompra } from './compras.service.js';
import { crearPagoProveedorSchema } from './pagos-proveedor.schemas.js';

export function serializarPagoProveedor(
  p: PagoProveedor & {
    proveedor?: { id: string; nombre: string; documento: string | null } | null;
    usuario?: { id: string; username: string; nombre: string } | null;
    aplicaciones?: Array<
      AplicacionPagoProveedor & {
        compra?: { id: string; consecutivo: string; fechaOperativa: Date } | null;
      }
    >;
  },
) {
  return {
    id: p.id,
    consecutivo: p.consecutivo,
    fecha: p.fecha,
    fechaOperativa: serializarFechaOperativa(p.fechaOperativa),
    proveedorId: p.proveedorId,
    proveedor: p.proveedor ?? null,
    montoPagado: decimalToNumber(p.montoPagado),
    descuentoProntoPago: decimalToNumber(p.descuentoProntoPago),
    totalAmortizado: toDecimal(p.montoPagado).plus(toDecimal(p.descuentoProntoPago)).toNumber(),
    medioPago: p.medioPago,
    referenciaPago: p.referenciaPago,
    saldoAnterior: decimalToNumber(p.saldoAnterior),
    saldoNuevo: decimalToNumber(p.saldoNuevo),
    estado: p.estado,
    observaciones: p.observaciones,
    usuarioId: p.usuarioId,
    usuario: p.usuario ?? null,
    aplicaciones: (p.aplicaciones ?? []).map((a) => ({
      id: a.id,
      compraId: a.compraId,
      compraConsecutivo: a.compra?.consecutivo ?? null,
      compraFechaOperativa: a.compra ? serializarFechaOperativa(a.compra.fechaOperativa) : null,
      montoAplicado: decimalToNumber(a.montoAplicado),
    })),
  };
}

export async function obtenerEstadoCuentaProveedor(prisma: PrismaClient, proveedorId: string) {
  const proveedor = await prisma.proveedor.findUnique({ where: { id: proveedorId } });
  if (!proveedor) {
    throw new NotFoundError('Proveedor no encontrado.');
  }

  const [comprasPendientes, pagos] = await Promise.all([
    prisma.compra.findMany({
      where: {
        proveedorId,
        estado: EstadoCompra.ACTIVA,
        saldoPendienteProveedor: { gt: 0 },
      },
      orderBy: [{ fechaVencimiento: 'asc' }, { fechaOperativa: 'asc' }, { createdAt: 'asc' }],
      include: {
        proveedor: { select: { id: true, nombre: true, documento: true } },
        detalles: {
          include: {
            producto: { select: { id: true, nombre: true, variedad: true, tipo: true } },
          },
        },
      },
    }),
    prisma.pagoProveedor.findMany({
      where: { proveedorId },
      take: 50,
      orderBy: [{ fechaOperativa: 'desc' }, { fecha: 'desc' }],
      include: {
        proveedor: { select: { id: true, nombre: true, documento: true } },
        usuario: { select: { id: true, username: true, nombre: true } },
        aplicaciones: {
          include: {
            compra: { select: { id: true, consecutivo: true, fechaOperativa: true } },
          },
        },
      },
    }),
  ]);

  return {
    proveedor: serializarProveedor(proveedor),
    comprasPendientes: comprasPendientes.map((c) => serializarCompra(c)),
    pagos: pagos.map(serializarPagoProveedor),
  };
}

export async function registrarPagoProveedor(
  prisma: PrismaClient,
  input: z.infer<typeof crearPagoProveedorSchema>,
  ctx: { usuarioId: string; ipOrigen?: string | null },
) {
  return prisma.$transaction(async (tx) => {
    const sesionCaja = await obtenerSesionAbiertaOrThrow(tx);

    await tx.$queryRaw(
      Prisma.sql`SELECT "id" FROM "proveedores" WHERE "id" = ${input.proveedorId}::uuid FOR UPDATE`,
    );
    const proveedor = await tx.proveedor.findUnique({ where: { id: input.proveedorId } });
    if (!proveedor) {
      throw new NotFoundError('Proveedor no encontrado.');
    }

    await tx.$queryRaw(
      Prisma.sql`SELECT "id" FROM "compras" WHERE "proveedor_id" = ${input.proveedorId}::uuid AND "estado" = 'ACTIVA' FOR UPDATE`,
    );

    const comprasAbiertas = await tx.compra.findMany({
      where: {
        proveedorId: proveedor.id,
        estado: EstadoCompra.ACTIVA,
        saldoPendienteProveedor: { gt: 0 },
      },
      orderBy: [{ fechaVencimiento: 'asc' }, { fechaOperativa: 'asc' }, { createdAt: 'asc' }],
    });

    const montoPagado = toDecimal(input.montoPagado).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
    const descuento = toDecimal(input.descuentoProntoPago).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
    const totalAmortizado = montoPagado.plus(descuento);
    const saldoAnterior = toDecimal(proveedor.saldoPorPagar);

    if (totalAmortizado.gt(saldoAnterior)) {
      throw new AppError(
        `El pago + descuento ($${round2(totalAmortizado)}) supera el saldo actual por pagar al proveedor ($${round2(saldoAnterior)}).`,
        422,
        'PAYMENT_EXCEEDS_BALANCE',
      );
    }

    const planAplicacion: Array<{ compraId: string; nuevoSaldoCompra: Decimal; montoAplicado: Decimal }> =
      [];

    if (input.modoAplicacion === 'FIFO') {
      let restante = totalAmortizado;
      for (const c of comprasAbiertas) {
        if (restante.lte(0)) break;
        const pendCompra = toDecimal(c.saldoPendienteProveedor);
        if (pendCompra.lte(0)) continue;
        const aplicar = Decimal.min(restante, pendCompra);
        planAplicacion.push({
          compraId: c.id,
          montoAplicado: aplicar,
          nuevoSaldoCompra: pendCompra.minus(aplicar),
        });
        restante = restante.minus(aplicar);
      }

      if (restante.gt(0)) {
        throw new AppError(
          `No existen compras a crédito con saldo suficiente para aplicar los $${round2(restante)} restantes.`,
          422,
          'INSUFFICIENT_OPEN_INVOICES',
        );
      }
    } else {
      const mapaAbiertas = new Map(comprasAbiertas.map((c) => [c.id, c]));
      const vistos = new Set<string>();
      let sumaManual = new Decimal(0);

      for (const item of input.aplicacionesManuales) {
        if (vistos.has(item.compraId)) {
          throw new AppError(
            'No repita la misma compra varias veces en la imputación manual.',
            422,
            'DUPLICATE_INVOICE_APPLICATION',
          );
        }
        vistos.add(item.compraId);

        const compra = mapaAbiertas.get(item.compraId);
        if (!compra) {
          throw new AppError(
            'Una de las compras seleccionadas no pertenece al proveedor o no tiene saldo pendiente.',
            422,
            'INVALID_INVOICE_TARGET',
          );
        }

        const montoAp = toDecimal(item.montoAplicado).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
        const pendCompra = toDecimal(compra.saldoPendienteProveedor);
        if (montoAp.gt(pendCompra)) {
          throw new AppError(
            `El monto asignado a ${compra.consecutivo} ($${round2(montoAp)}) supera su saldo pendiente ($${round2(pendCompra)}).`,
            422,
            'APPLICATION_EXCEEDS_INVOICE_BALANCE',
          );
        }

        sumaManual = sumaManual.plus(montoAp);
        planAplicacion.push({
          compraId: compra.id,
          montoAplicado: montoAp,
          nuevoSaldoCompra: pendCompra.minus(montoAp),
        });
      }

      if (!sumaManual.eq(totalAmortizado)) {
        throw new AppError(
          `En imputación MANUAL la suma aplicada a compras ($${round2(sumaManual)}) debe coincidir exactamente con Monto Pagado + Descuento ($${round2(totalAmortizado)}).`,
          422,
          'MANUAL_ALLOCATION_MISMATCH',
        );
      }
    }

    const saldoNuevo = saldoAnterior.minus(totalAmortizado);
    const consecutivo = await generarSiguienteConsecutivo(tx, 'PAGO_PROVEEDOR');

    const pago = await tx.pagoProveedor.create({
      data: {
        consecutivo,
        fechaOperativa: sesionCaja.fechaOperativa,
        proveedorId: proveedor.id,
        montoPagado: round2(montoPagado),
        descuentoProntoPago: round2(descuento),
        medioPago: input.medioPago,
        referenciaPago: input.referenciaPago?.trim() || null,
        saldoAnterior: round2(saldoAnterior),
        saldoNuevo: round2(saldoNuevo),
        estado: EstadoOperacion.ACTIVA,
        observaciones: input.observaciones?.trim() || null,
        usuarioId: ctx.usuarioId,
        aplicaciones: {
          create: planAplicacion.map((p) => ({
            compraId: p.compraId,
            montoAplicado: round2(p.montoAplicado),
          })),
        },
      },
    });

    for (const ap of planAplicacion) {
      await tx.compra.update({
        where: { id: ap.compraId },
        data: { saldoPendienteProveedor: round2(ap.nuevoSaldoCompra) },
      });
    }

    await tx.proveedor.update({
      where: { id: proveedor.id },
      data: { saldoPorPagar: round2(saldoNuevo) },
    });

    if (montoPagado.gt(0)) {
      await registrarMovimientoCaja(tx, {
        sesionCaja,
        tipo: TipoMovimientoCaja.EGRESO,
        naturaleza: NaturalezaMovimientoCaja.COMPRA_PROVEEDOR,
        categoria: 'Pago a Proveedor',
        medioPago: input.medioPago,
        monto: montoPagado,
        referenciaPago: input.referenciaPago || null,
        origenTipo: 'PAGO_PROVEEDOR',
        origenId: pago.id,
        observaciones: `Comprobante de egreso ${consecutivo} (${proveedor.nombre})`,
        usuarioId: ctx.usuarioId,
      });
    }

    const completo = await tx.pagoProveedor.findUniqueOrThrow({
      where: { id: pago.id },
      include: {
        proveedor: { select: { id: true, nombre: true, documento: true } },
        usuario: { select: { id: true, username: true, nombre: true } },
        aplicaciones: {
          include: {
            compra: { select: { id: true, consecutivo: true, fechaOperativa: true } },
          },
        },
      },
    });

    const serializado = serializarPagoProveedor(completo);

    await registrarAuditoria(tx, {
      usuarioId: ctx.usuarioId,
      entidad: 'PagoProveedor',
      entidadId: pago.id,
      accion: AccionAuditoria.CREAR,
      valorNuevo: serializado,
      motivo: input.observaciones?.trim() || `Pago a proveedor ${consecutivo}`,
      ipOrigen: ctx.ipOrigen,
    });

    return serializado;
  });
}

export async function anularPagoProveedor(
  prisma: PrismaClient,
  pagoId: string,
  motivo: string,
  ctx: { usuarioId: string; ipOrigen?: string | null },
) {
  return prisma.$transaction(async (tx) => {
    const sesionAbierta = await obtenerSesionAbiertaOrThrow(tx);

    await tx.$queryRaw(
      Prisma.sql`SELECT "id" FROM "pagos_proveedor" WHERE "id" = ${pagoId}::uuid FOR UPDATE`,
    );

    const antes = await tx.pagoProveedor.findUnique({
      where: { id: pagoId },
      include: {
        proveedor: { select: { id: true, nombre: true, documento: true } },
        usuario: { select: { id: true, username: true, nombre: true } },
        aplicaciones: {
          include: {
            compra: { select: { id: true, consecutivo: true, fechaOperativa: true } },
          },
        },
      },
    });

    if (!antes) {
      throw new NotFoundError('Comprobante de pago a proveedor no encontrado.');
    }
    if (antes.estado === EstadoOperacion.ANULADA) {
      throw new AppError(
        `El comprobante ${antes.consecutivo} ya se encuentra ANULADO.`,
        422,
        'ALREADY_ANNULLED',
      );
    }

    await tx.$queryRaw(
      Prisma.sql`SELECT "id" FROM "proveedores" WHERE "id" = ${antes.proveedorId}::uuid FOR UPDATE`,
    );
    const proveedor = await tx.proveedor.findUniqueOrThrow({ where: { id: antes.proveedorId } });

    for (const ap of antes.aplicaciones) {
      await tx.$queryRaw(
        Prisma.sql`SELECT "id" FROM "compras" WHERE "id" = ${ap.compraId}::uuid FOR UPDATE`,
      );
      const compra = await tx.compra.findUniqueOrThrow({ where: { id: ap.compraId } });
      const restaurado = toDecimal(compra.saldoPendienteProveedor).plus(toDecimal(ap.montoAplicado));
      await tx.compra.update({
        where: { id: compra.id },
        data: { saldoPendienteProveedor: round2(restaurado) },
      });
    }

    const totalRestaurarProv = toDecimal(antes.montoPagado).plus(
      toDecimal(antes.descuentoProntoPago),
    );
    const nuevoSaldoProv = toDecimal(proveedor.saldoPorPagar).plus(totalRestaurarProv);
    await tx.proveedor.update({
      where: { id: proveedor.id },
      data: { saldoPorPagar: round2(nuevoSaldoProv) },
    });

    await reversarMovimientosCajaPorOrigen(tx, {
      sesionAbierta,
      origenTipo: 'PAGO_PROVEEDOR',
      origenId: antes.id,
      motivo,
      usuarioId: ctx.usuarioId,
    });

    const despues = await tx.pagoProveedor.update({
      where: { id: pagoId },
      data: {
        estado: EstadoOperacion.ANULADA,
        observaciones: antes.observaciones
          ? `${antes.observaciones} | ANULADO: ${motivo.trim()}`
          : `ANULADO: ${motivo.trim()}`,
      },
      include: {
        proveedor: { select: { id: true, nombre: true, documento: true } },
        usuario: { select: { id: true, username: true, nombre: true } },
        aplicaciones: {
          include: {
            compra: { select: { id: true, consecutivo: true, fechaOperativa: true } },
          },
        },
      },
    });

    const serialAntes = serializarPagoProveedor(antes);
    const serialDespues = serializarPagoProveedor(despues);

    await registrarAuditoria(tx, {
      usuarioId: ctx.usuarioId,
      entidad: 'PagoProveedor',
      entidadId: pagoId,
      accion: AccionAuditoria.ANULAR,
      valorAnterior: serialAntes,
      valorNuevo: serialDespues,
      motivo: motivo.trim(),
      ipOrigen: ctx.ipOrigen,
    });

    return serialDespues;
  });
}

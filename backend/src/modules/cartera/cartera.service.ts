import {
  AbonoCliente,
  AccionAuditoria,
  AplicacionAbonoCliente,
  EstadoOperacion,
  EstadoVenta,
  NaturalezaMovimientoCaja,
  Prisma,
  PrismaClient,
  TipoMovimientoCaja,
} from '@prisma/client';
import { Decimal } from 'decimal.js';
import { z } from 'zod';
import { decimalToNumber, round2, toDecimal } from '../../utils/decimal.js';
import { AppError, NotFoundError } from '../../utils/errors.js';
import {
  obtenerFechaHoyLocal,
  parseFechaOperativa,
  serializarFechaOperativa,
} from '../../utils/fechas.js';
import { registrarAuditoria } from '../auditoria/auditoria.service.js';
import {
  obtenerSesionAbiertaOrThrow,
  registrarMovimientoCaja,
  reversarMovimientosCajaPorOrigen,
} from '../caja/caja.service.js';
import { serializarCliente } from '../clientes/clientes.routes.js';
import { generarSiguienteConsecutivo } from '../configuracion/configuracion.service.js';
import {
  calcularDiasMora,
  evaluarRiesgoCreditoCliente,
  serializarVenta,
} from '../ventas/ventas.service.js';
import { crearAbonoClienteSchema } from './cartera.schemas.js';

export function serializarAbonoCliente(
  a: AbonoCliente & {
    cliente?: { id: string; nombre: string; documento: string | null } | null;
    usuario?: { id: string; username: string; nombre: string } | null;
    aplicaciones?: Array<
      AplicacionAbonoCliente & {
        venta?: { id: string; consecutivo: string; fechaOperativa: Date } | null;
      }
    >;
  },
) {
  return {
    id: a.id,
    consecutivo: a.consecutivo,
    fecha: a.fecha,
    fechaOperativa: serializarFechaOperativa(a.fechaOperativa),
    clienteId: a.clienteId,
    cliente: a.cliente ?? null,
    montoRecibido: decimalToNumber(a.montoRecibido),
    descuentoProntoPago: decimalToNumber(a.descuentoProntoPago),
    totalAcreditado: toDecimal(a.montoRecibido).plus(toDecimal(a.descuentoProntoPago)).toNumber(),
    medioPago: a.medioPago,
    referenciaPago: a.referenciaPago,
    saldoAnterior: decimalToNumber(a.saldoAnterior),
    saldoNuevo: decimalToNumber(a.saldoNuevo),
    estado: a.estado,
    observaciones: a.observaciones,
    usuarioId: a.usuarioId,
    usuario: a.usuario ?? null,
    aplicaciones: (a.aplicaciones ?? []).map((ap) => ({
      id: ap.id,
      ventaId: ap.ventaId,
      ventaConsecutivo: ap.venta?.consecutivo ?? null,
      ventaFechaOperativa: ap.venta ? serializarFechaOperativa(ap.venta.fechaOperativa) : null,
      montoAplicado: decimalToNumber(ap.montoAplicado),
    })),
  };
}

export async function obtenerResumenCartera(prisma: PrismaClient) {
  const fechaHoy = parseFechaOperativa(obtenerFechaHoyLocal());

  const facturasAbiertas = await prisma.venta.findMany({
    where: {
      estado: { in: [EstadoVenta.ACTIVA, EstadoVenta.DEVUELTA_PARCIAL] },
      saldoPendiente: { gt: 0 },
    },
    select: {
      id: true,
      consecutivo: true,
      clienteId: true,
      fechaVencimiento: true,
      saldoPendiente: true,
    },
  });

  let alDia = new Decimal(0);
  let mora1a15 = new Decimal(0);
  let mora16a30 = new Decimal(0);
  let moraMayor30 = new Decimal(0);

  for (const f of facturasAbiertas) {
    const saldo = toDecimal(f.saldoPendiente);
    const dias = calcularDiasMora(f.fechaVencimiento, fechaHoy);
    if (dias <= 0) {
      alDia = alDia.plus(saldo);
    } else if (dias <= 15) {
      mora1a15 = mora1a15.plus(saldo);
    } else if (dias <= 30) {
      mora16a30 = mora16a30.plus(saldo);
    } else {
      moraMayor30 = moraMayor30.plus(saldo);
    }
  }

  const totalVencida = mora1a15.plus(mora16a30).plus(moraMayor30);
  const totalCartera = alDia.plus(totalVencida);

  return {
    fechaCorte: serializarFechaOperativa(fechaHoy),
    facturasAbiertasCount: facturasAbiertas.length,
    totalCartera: totalCartera.toNumber(),
    totalVencida: totalVencida.toNumber(),
    edades: {
      alDia: alDia.toNumber(),
      mora1a15: mora1a15.toNumber(),
      mora16a30: mora16a30.toNumber(),
      moraMayor30: moraMayor30.toNumber(),
    },
  };
}

export async function obtenerEstadoCuentaCliente(prisma: PrismaClient, clienteId: string) {
  const cliente = await prisma.cliente.findUnique({ where: { id: clienteId } });
  if (!cliente) {
    throw new NotFoundError('Cliente no encontrado.');
  }

  const fechaHoy = parseFechaOperativa(obtenerFechaHoyLocal());

  const [facturasPendientes, abonos, riesgoActual] = await Promise.all([
    prisma.venta.findMany({
      where: {
        clienteId,
        estado: { in: [EstadoVenta.ACTIVA, EstadoVenta.DEVUELTA_PARCIAL] },
        saldoPendiente: { gt: 0 },
      },
      orderBy: [{ fechaVencimiento: 'asc' }, { fechaOperativa: 'asc' }, { createdAt: 'asc' }],
      include: {
        cliente: {
          select: {
            id: true,
            nombre: true,
            documento: true,
            esMostrador: true,
            nivelRiesgo: true,
          },
        },
        detalles: {
          include: {
            producto: { select: { id: true, nombre: true, variedad: true, tipo: true } },
          },
        },
      },
    }),
    prisma.abonoCliente.findMany({
      where: { clienteId },
      take: 50,
      orderBy: [{ fechaOperativa: 'desc' }, { fecha: 'desc' }],
      include: {
        cliente: { select: { id: true, nombre: true, documento: true } },
        usuario: { select: { id: true, username: true, nombre: true } },
        aplicaciones: {
          include: {
            venta: { select: { id: true, consecutivo: true, fechaOperativa: true } },
          },
        },
      },
    }),
    evaluarRiesgoCreditoCliente(prisma, cliente, new Decimal(0), fechaHoy),
  ]);

  return {
    cliente: serializarCliente(cliente),
    riesgoActual,
    facturasPendientes: facturasPendientes.map((v) => serializarVenta(v, fechaHoy)),
    abonos: abonos.map(serializarAbonoCliente),
  };
}

export async function registrarAbonoCliente(
  prisma: PrismaClient,
  input: z.infer<typeof crearAbonoClienteSchema>,
  ctx: { usuarioId: string; ipOrigen?: string | null },
) {
  return prisma.$transaction(async (tx) => {
    const sesionCaja = await obtenerSesionAbiertaOrThrow(tx);

    await tx.$queryRaw(
      Prisma.sql`SELECT "id" FROM "clientes" WHERE "id" = ${input.clienteId}::uuid FOR UPDATE`,
    );
    const cliente = await tx.cliente.findUnique({ where: { id: input.clienteId } });
    if (!cliente) {
      throw new NotFoundError('Cliente no encontrado.');
    }

    await tx.$queryRaw(
      Prisma.sql`SELECT "id" FROM "ventas" WHERE "cliente_id" = ${input.clienteId}::uuid AND "estado" IN ('ACTIVA', 'DEVUELTA_PARCIAL') FOR UPDATE`,
    );

    const facturasAbiertas = await tx.venta.findMany({
      where: {
        clienteId: cliente.id,
        estado: { in: [EstadoVenta.ACTIVA, EstadoVenta.DEVUELTA_PARCIAL] },
        saldoPendiente: { gt: 0 },
      },
      orderBy: [{ fechaVencimiento: 'asc' }, { fechaOperativa: 'asc' }, { createdAt: 'asc' }],
    });

    const montoRecibido = toDecimal(input.montoRecibido).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
    const descuento = toDecimal(input.descuentoProntoPago).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
    const totalAcreditado = montoRecibido.plus(descuento);
    const saldoAnterior = toDecimal(cliente.saldoPorCobrar);

    if (totalAcreditado.gt(saldoAnterior)) {
      throw new AppError(
        `El abono + descuento ($${round2(totalAcreditado)}) supera el saldo actual por cobrar al cliente ($${round2(saldoAnterior)}).`,
        422,
        'ABONO_EXCEEDS_BALANCE',
      );
    }

    const planAplicacion: Array<{ ventaId: string; montoAplicado: Decimal; nuevoSaldoVenta: Decimal }> =
      [];

    if (input.modoAplicacion === 'FIFO') {
      let restante = totalAcreditado;
      for (const f of facturasAbiertas) {
        if (restante.lte(0)) break;
        const pendFactura = toDecimal(f.saldoPendiente);
        if (pendFactura.lte(0)) continue;
        const aplicar = Decimal.min(restante, pendFactura);
        planAplicacion.push({
          ventaId: f.id,
          montoAplicado: aplicar,
          nuevoSaldoVenta: pendFactura.minus(aplicar),
        });
        restante = restante.minus(aplicar);
      }

      if (restante.gt(0)) {
        throw new AppError(
          `No existen facturas abiertas con saldo suficiente para imputar los $${round2(restante)} restantes.`,
          422,
          'INSUFFICIENT_OPEN_INVOICES',
        );
      }
    } else {
      const mapaFacturas = new Map(facturasAbiertas.map((f) => [f.id, f]));
      const vistos = new Set<string>();
      let sumaManual = new Decimal(0);

      for (const item of input.aplicacionesManuales) {
        if (vistos.has(item.ventaId)) {
          throw new AppError(
            'No repita la misma factura varias veces en la imputación manual.',
            422,
            'DUPLICATE_INVOICE_APPLICATION',
          );
        }
        vistos.add(item.ventaId);

        const factura = mapaFacturas.get(item.ventaId);
        if (!factura) {
          throw new AppError(
            'Una de las facturas elegidas no pertenece al cliente o no tiene saldo pendiente.',
            422,
            'INVALID_INVOICE_TARGET',
          );
        }

        const montoAp = toDecimal(item.montoAplicado).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
        const pendFactura = toDecimal(factura.saldoPendiente);
        if (montoAp.gt(pendFactura)) {
          throw new AppError(
            `El monto aplicado a ${factura.consecutivo} ($${round2(montoAp)}) supera su saldo pendiente ($${round2(pendFactura)}).`,
            422,
            'APPLICATION_EXCEEDS_INVOICE_BALANCE',
          );
        }

        sumaManual = sumaManual.plus(montoAp);
        planAplicacion.push({
          ventaId: factura.id,
          montoAplicado: montoAp,
          nuevoSaldoVenta: pendFactura.minus(montoAp),
        });
      }

      if (!sumaManual.eq(totalAcreditado)) {
        throw new AppError(
          `En modo MANUAL la suma aplicada a facturas ($${round2(sumaManual)}) debe coincidir exactamente con Monto Recibido + Descuento ($${round2(totalAcreditado)}).`,
          422,
          'MANUAL_ALLOCATION_MISMATCH',
        );
      }
    }

    const saldoNuevo = saldoAnterior.minus(totalAcreditado);
    const consecutivo = await generarSiguienteConsecutivo(tx, 'ABONO_CLIENTE');

    const abono = await tx.abonoCliente.create({
      data: {
        consecutivo,
        fechaOperativa: sesionCaja.fechaOperativa,
        clienteId: cliente.id,
        montoRecibido: round2(montoRecibido),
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
            ventaId: p.ventaId,
            montoAplicado: round2(p.montoAplicado),
          })),
        },
      },
    });

    for (const ap of planAplicacion) {
      await tx.venta.update({
        where: { id: ap.ventaId },
        data: { saldoPendiente: round2(ap.nuevoSaldoVenta) },
      });
    }

    await tx.cliente.update({
      where: { id: cliente.id },
      data: { saldoPorCobrar: round2(saldoNuevo) },
    });

    // Spec §12.3: el descuento por pronto pago no finge movimiento de efectivo; solo ingresa montoRecibido
    if (montoRecibido.gt(0)) {
      await registrarMovimientoCaja(tx, {
        sesionCaja,
        tipo: TipoMovimientoCaja.INGRESO,
        naturaleza: NaturalezaMovimientoCaja.CARTERA_CLIENTE,
        categoria: 'Abono de Cartera Clientes',
        medioPago: input.medioPago,
        monto: montoRecibido,
        referenciaPago: input.referenciaPago || null,
        origenTipo: 'ABONO_CLIENTE',
        origenId: abono.id,
        observaciones: `Recibo de cartera ${consecutivo} (${cliente.nombre})`,
        usuarioId: ctx.usuarioId,
      });
    }

    const completo = await tx.abonoCliente.findUniqueOrThrow({
      where: { id: abono.id },
      include: {
        cliente: { select: { id: true, nombre: true, documento: true } },
        usuario: { select: { id: true, username: true, nombre: true } },
        aplicaciones: {
          include: {
            venta: { select: { id: true, consecutivo: true, fechaOperativa: true } },
          },
        },
      },
    });

    const serializado = serializarAbonoCliente(completo);

    await registrarAuditoria(tx, {
      usuarioId: ctx.usuarioId,
      entidad: 'AbonoCliente',
      entidadId: abono.id,
      accion: AccionAuditoria.CREAR,
      valorNuevo: serializado,
      motivo: input.observaciones?.trim() || `Recibo de abono ${consecutivo}`,
      ipOrigen: ctx.ipOrigen,
    });

    return serializado;
  });
}

export async function anularAbonoCliente(
  prisma: PrismaClient,
  abonoId: string,
  motivo: string,
  ctx: { usuarioId: string; ipOrigen?: string | null },
) {
  return prisma.$transaction(async (tx) => {
    const sesionAbierta = await obtenerSesionAbiertaOrThrow(tx);

    await tx.$queryRaw(
      Prisma.sql`SELECT "id" FROM "abonos_cliente" WHERE "id" = ${abonoId}::uuid FOR UPDATE`,
    );

    const antes = await tx.abonoCliente.findUnique({
      where: { id: abonoId },
      include: {
        cliente: { select: { id: true, nombre: true, documento: true } },
        usuario: { select: { id: true, username: true, nombre: true } },
        aplicaciones: {
          include: {
            venta: { select: { id: true, consecutivo: true, fechaOperativa: true } },
          },
        },
      },
    });

    if (!antes) {
      throw new NotFoundError('Recibo de abono no encontrado.');
    }
    if (antes.estado === EstadoOperacion.ANULADA) {
      throw new AppError(
        `El recibo ${antes.consecutivo} ya se encuentra ANULADO.`,
        422,
        'ALREADY_ANNULLED',
      );
    }

    await tx.$queryRaw(
      Prisma.sql`SELECT "id" FROM "clientes" WHERE "id" = ${antes.clienteId}::uuid FOR UPDATE`,
    );
    const cliente = await tx.cliente.findUniqueOrThrow({ where: { id: antes.clienteId } });

    for (const ap of antes.aplicaciones) {
      await tx.$queryRaw(
        Prisma.sql`SELECT "id" FROM "ventas" WHERE "id" = ${ap.ventaId}::uuid FOR UPDATE`,
      );
      const factura = await tx.venta.findUniqueOrThrow({ where: { id: ap.ventaId } });
      const restaurado = toDecimal(factura.saldoPendiente).plus(toDecimal(ap.montoAplicado));
      await tx.venta.update({
        where: { id: factura.id },
        data: { saldoPendiente: round2(restaurado) },
      });
    }

    const totalRestaurarCliente = toDecimal(antes.montoRecibido).plus(
      toDecimal(antes.descuentoProntoPago),
    );
    const nuevoSaldoCliente = toDecimal(cliente.saldoPorCobrar).plus(totalRestaurarCliente);
    await tx.cliente.update({
      where: { id: cliente.id },
      data: { saldoPorCobrar: round2(nuevoSaldoCliente) },
    });

    await reversarMovimientosCajaPorOrigen(tx, {
      sesionAbierta,
      origenTipo: 'ABONO_CLIENTE',
      origenId: antes.id,
      motivo,
      usuarioId: ctx.usuarioId,
    });

    const despues = await tx.abonoCliente.update({
      where: { id: abonoId },
      data: {
        estado: EstadoOperacion.ANULADA,
        observaciones: antes.observaciones
          ? `${antes.observaciones} | ANULADO: ${motivo.trim()}`
          : `ANULADO: ${motivo.trim()}`,
      },
      include: {
        cliente: { select: { id: true, nombre: true, documento: true } },
        usuario: { select: { id: true, username: true, nombre: true } },
        aplicaciones: {
          include: {
            venta: { select: { id: true, consecutivo: true, fechaOperativa: true } },
          },
        },
      },
    });

    const serialAntes = serializarAbonoCliente(antes);
    const serialDespues = serializarAbonoCliente(despues);

    await registrarAuditoria(tx, {
      usuarioId: ctx.usuarioId,
      entidad: 'AbonoCliente',
      entidadId: abonoId,
      accion: AccionAuditoria.ANULAR,
      valorAnterior: serialAntes,
      valorNuevo: serialDespues,
      motivo: motivo.trim(),
      ipOrigen: ctx.ipOrigen,
    });

    return serialDespues;
  });
}

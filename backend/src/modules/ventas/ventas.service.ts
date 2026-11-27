import {
  AccionAuditoria,
  Cliente,
  DetalleDevolucionVenta,
  DetalleVenta,
  DevolucionVenta,
  EstadoOperacion,
  EstadoVenta,
  ModalidadPago,
  NaturalezaMovimientoCaja,
  NivelRiesgoCliente,
  Prisma,
  PrismaClient,
  TipoMovimientoCaja,
  TipoMovimientoInventario,
  Venta,
} from '@prisma/client';
import { Decimal } from 'decimal.js';
import crypto from 'node:crypto';
import { z } from 'zod';
import { decimalOrNullToNumber, decimalToNumber, round2, toDecimal } from '../../utils/decimal.js';
import { AppError, NotFoundError } from '../../utils/errors.js';
import { parseFechaOperativa, serializarFechaOperativa } from '../../utils/fechas.js';
import { registrarAuditoria } from '../auditoria/auditoria.service.js';
import {
  DbClient,
  obtenerSesionAbiertaOrThrow,
  registrarMovimientoCaja,
  reversarMovimientosCajaPorOrigen,
} from '../caja/caja.service.js';
import { generarSiguienteConsecutivo } from '../configuracion/configuracion.service.js';
import {
  aplicarEntradaInventario,
  aplicarSalidaInventario,
  bloquearProductosPorIds,
  reversarEntradaInventarioPorAnulacion,
  reversarSalidaInventarioPorAnulacion,
} from '../inventario/inventario.service.js';
import { crearDevolucionVentaSchema, crearVentaSchema } from './ventas.schemas.js';

function sumarDiasUtc(fechaBase: Date, dias: number): Date {
  const resultado = new Date(fechaBase.getTime());
  resultado.setUTCDate(resultado.getUTCDate() + Math.max(0, dias));
  return resultado;
}

export function calcularDiasMora(
  fechaVencimiento: Date | null | undefined,
  fechaReferencia: Date,
): number {
  if (!fechaVencimiento) return 0;
  const msPorDia = 24 * 60 * 60 * 1000;
  const diff = Math.floor((fechaReferencia.getTime() - fechaVencimiento.getTime()) / msPorDia);
  return diff > 0 ? diff : 0;
}

export function serializarVenta(
  v: Venta & {
    cliente?: {
      id: string;
      nombre: string;
      documento: string | null;
      esMostrador: boolean;
      nivelRiesgo: string;
    } | null;
    usuario?: { id: string; username: string; nombre: string } | null;
    detalles?: Array<
      DetalleVenta & {
        producto?: { id: string; nombre: string; variedad: string; tipo: string } | null;
      }
    >;
    devoluciones?: Array<DevolucionVenta & { detalles?: DetalleDevolucionVenta[] }>;
  },
  fechaRefMora?: Date,
) {
  const totalBultos = (v.detalles ?? []).reduce(
    (acc, d) => acc.plus(toDecimal(d.cantidadBultos)),
    new Decimal(0),
  );
  const diasMora =
    fechaRefMora && toDecimal(v.saldoPendiente).gt(0)
      ? calcularDiasMora(v.fechaVencimiento, fechaRefMora)
      : 0;

  return {
    id: v.id,
    consecutivo: v.consecutivo,
    fecha: v.fecha,
    fechaOperativa: serializarFechaOperativa(v.fechaOperativa),
    clienteId: v.clienteId,
    cliente: v.cliente ?? null,
    vendedorReferencia: v.vendedorReferencia,
    modalidadPago: v.modalidadPago,
    medioPagoInicial: v.medioPagoInicial,
    referenciaPago: v.referenciaPago,
    fechaVencimiento: serializarFechaOperativa(v.fechaVencimiento),
    diasMora,
    totalBultos: totalBultos.toNumber(),
    subtotal: decimalToNumber(v.subtotal),
    descuentoTotal: decimalToNumber(v.descuentoTotal),
    total: decimalToNumber(v.total),
    abonoInicial: decimalToNumber(v.abonoInicial),
    saldoPendiente: decimalToNumber(v.saldoPendiente),
    estado: v.estado,
    observaciones: v.observaciones,
    usuarioId: v.usuarioId,
    usuario: v.usuario ?? null,
    detalles: (v.detalles ?? []).map((d) => {
      const cantVendida = toDecimal(d.cantidadBultos);
      const cantDevuelta = toDecimal(d.cantidadDevuelta);
      return {
        id: d.id,
        productoId: d.productoId,
        producto: d.producto ?? null,
        cantidadBultos: cantVendida.toNumber(),
        cantidadDevuelta: cantDevuelta.toNumber(),
        cantidadDisponibleDevolver: cantVendida.minus(cantDevuelta).toNumber(),
        precioUnitario: decimalToNumber(d.precioUnitario),
        descuento: decimalToNumber(d.descuento),
        subtotal: decimalToNumber(d.subtotal),
        costoUnitarioPromedioHistorico: decimalToNumber(d.costoUnitarioPromedioHistorico),
      };
    }),
    ...(v.devoluciones
      ? {
          devoluciones: v.devoluciones.map((dv) => serializarDevolucionVenta(dv)),
        }
      : {}),
  };
}

export function serializarDevolucionVenta(
  dv: DevolucionVenta & {
    venta?: { id: string; consecutivo: string; cliente?: { id: string; nombre: string } | null } | null;
    usuario?: { id: string; username: string; nombre: string } | null;
    detalles?: Array<
      DetalleDevolucionVenta & {
        detalleVenta?:
          | (DetalleVenta & {
              producto?: { id: string; nombre: string; variedad: string } | null;
            })
          | null;
      }
    >;
  },
) {
  return {
    id: dv.id,
    consecutivo: dv.consecutivo,
    fecha: dv.fecha,
    fechaOperativa: serializarFechaOperativa(dv.fechaOperativa),
    ventaId: dv.ventaId,
    venta: dv.venta ?? null,
    totalDevuelto: decimalToNumber(dv.totalDevuelto),
    montoAplicadoCartera: decimalToNumber(dv.montoAplicadoCartera),
    montoReembolsadoCaja: decimalToNumber(dv.montoReembolsadoCaja),
    medioPagoReembolso: dv.medioPagoReembolso,
    estado: dv.estado,
    motivo: dv.motivo,
    usuarioId: dv.usuarioId,
    usuario: dv.usuario ?? null,
    detalles: (dv.detalles ?? []).map((d) => ({
      id: d.id,
      detalleVentaId: d.detalleVentaId,
      producto: d.detalleVenta?.producto ?? null,
      cantidadBultos: decimalToNumber(d.cantidadBultos),
      valorUnitarioDevuelto: decimalToNumber(d.valorUnitarioDevuelto),
      subtotalDevuelto: decimalToNumber(d.subtotalDevuelto),
      costoUnitarioRestaurado: decimalToNumber(d.costoUnitarioRestaurado),
    })),
  };
}

export async function evaluarRiesgoCreditoCliente(
  tx: DbClient,
  cliente: Cliente,
  montoCreditoNuevo: Decimal,
  fechaOperativa: Date,
) {
  const facturasAbiertas = await tx.venta.findMany({
    where: {
      clienteId: cliente.id,
      estado: { in: [EstadoVenta.ACTIVA, EstadoVenta.DEVUELTA_PARCIAL] },
      saldoPendiente: { gt: 0 },
    },
    select: { id: true, consecutivo: true, fechaVencimiento: true, saldoPendiente: true },
  });

  const facturasVencidas = facturasAbiertas.filter(
    (f) => f.fechaVencimiento !== null && f.fechaVencimiento < fechaOperativa,
  );

  const saldoActual = toDecimal(cliente.saldoPorCobrar);
  const nuevoSaldoProyectado = saldoActual.plus(montoCreditoNuevo);
  const cupo = cliente.cupoCredito !== null ? toDecimal(cliente.cupoCredito) : null;
  const superaCupo = cupo !== null && nuevoSaldoProyectado.gt(cupo);
  const tieneCarteraVencida = facturasVencidas.length > 0;

  return {
    nivelRiesgo: cliente.nivelRiesgo,
    saldoActual: saldoActual.toNumber(),
    cupoCredito: decimalOrNullToNumber(cliente.cupoCredito),
    nuevoSaldoProyectado: nuevoSaldoProyectado.toNumber(),
    tieneCarteraVencida,
    cantidadFacturasVencidas: facturasVencidas.length,
    superaCupo,
  };
}

export async function registrarVenta(
  prisma: PrismaClient,
  input: z.infer<typeof crearVentaSchema>,
  ctx: { usuarioId: string; ipOrigen?: string | null },
) {
  const setProductos = new Set<string>();
  for (const det of input.detalles) {
    if (setProductos.has(det.productoId)) {
      throw new AppError(
        'No repita el mismo producto en varias líneas de la venta; sume los bultos en una sola línea.',
        422,
        'DUPLICATE_PRODUCT_LINE',
      );
    }
    setProductos.add(det.productoId);
  }

  let fechaVencManual: Date | null = null;
  if (input.fechaVencimiento) {
    try {
      fechaVencManual = parseFechaOperativa(input.fechaVencimiento);
    } catch (err) {
      throw new AppError(
        err instanceof Error ? err.message : 'Fecha de vencimiento inválida',
        422,
        'INVALID_DUE_DATE',
      );
    }
  }

  return prisma.$transaction(async (tx) => {
    const sesionCaja = await obtenerSesionAbiertaOrThrow(tx);

    await tx.$queryRaw(
      Prisma.sql`SELECT "id" FROM "clientes" WHERE "id" = ${input.clienteId}::uuid FOR UPDATE`,
    );
    const cliente = await tx.cliente.findUnique({ where: { id: input.clienteId } });
    if (!cliente) {
      throw new NotFoundError('Cliente no encontrado.');
    }
    if (!cliente.activo) {
      throw new AppError(
        `El cliente "${cliente.nombre}" se encuentra inactivo.`,
        422,
        'INACTIVE_CLIENT',
      );
    }

    const mapaProductos = await bloquearProductosPorIds(
      tx,
      input.detalles.map((d) => d.productoId),
    );
    for (const prod of mapaProductos.values()) {
      if (!prod.activo) {
        throw new AppError(
          `El producto "${prod.nombre}" está inactivo y no puede venderse.`,
          422,
          'INACTIVE_PRODUCT',
        );
      }
    }

    let subtotalBruto = new Decimal(0);
    let descuentoTotal = new Decimal(0);

    const preLineas = input.detalles.map((d) => {
      const cantidad = toDecimal(d.cantidadBultos).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
      const precioUnitario = toDecimal(d.precioUnitario).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
      const descuento = toDecimal(d.descuento).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
      const brutoLinea = cantidad.mul(precioUnitario).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);

      if (descuento.gt(brutoLinea)) {
        const prod = mapaProductos.get(d.productoId)!;
        throw new AppError(
          `El descuento ($${round2(descuento)}) supera el valor de la línea para "${prod.nombre}" ($${round2(brutoLinea)}).`,
          422,
          'DISCOUNT_EXCEEDS_SUBTOTAL',
        );
      }

      const subtotalLinea = brutoLinea.minus(descuento);
      subtotalBruto = subtotalBruto.plus(brutoLinea);
      descuentoTotal = descuentoTotal.plus(descuento);

      return {
        productoId: d.productoId,
        cantidadBultos: cantidad,
        precioUnitario,
        descuento,
        subtotal: subtotalLinea,
      };
    });

    const totalVenta = subtotalBruto.minus(descuentoTotal);

    let abonoInicial = new Decimal(0);
    let saldoPendiente = new Decimal(0);
    let fechaVencimiento: Date | null = null;
    let evaluacionRiesgo: Awaited<ReturnType<typeof evaluarRiesgoCreditoCliente>> | null = null;

    if (input.modalidadPago === ModalidadPago.CONTADO) {
      abonoInicial = totalVenta;
      saldoPendiente = new Decimal(0);
    } else {
      // Reglas estrictas de Crédito y Nivel de Riesgo (Spec §11.1, §12.2)
      if (cliente.esMostrador) {
        throw new AppError(
          'El Cliente Mostrador solo admite ventas de CONTADO pagadas al 100%. Seleccione un cliente nominal para ventas a crédito.',
          422,
          'MOSTRADOR_NO_CREDIT',
        );
      }

      if (cliente.nivelRiesgo === NivelRiesgoCliente.BLOQUEADO) {
        throw new AppError(
          `El cliente "${cliente.nombre}" tiene nivel de riesgo BLOQUEADO: únicamente se permiten ventas de CONTADO pagadas al 100%.`,
          422,
          'CLIENT_CREDIT_BLOCKED',
        );
      }

      abonoInicial = toDecimal(input.abonoInicial).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
      if (abonoInicial.gt(totalVenta)) {
        throw new AppError(
          `El abono inicial ($${round2(abonoInicial)}) no puede superar el total de la venta ($${round2(totalVenta)}).`,
          422,
          'INITIAL_PAYMENT_EXCEEDS_TOTAL',
        );
      }
      if (abonoInicial.eq(totalVenta) && totalVenta.gt(0)) {
        throw new AppError(
          'Si el cliente cancela el 100% de la venta de inmediato, utilice modalidad CONTADO.',
          422,
          'USE_CASH_MODALITY',
        );
      }

      saldoPendiente = totalVenta.minus(abonoInicial);
      evaluacionRiesgo = await evaluarRiesgoCreditoCliente(
        tx,
        cliente,
        saldoPendiente,
        sesionCaja.fechaOperativa,
      );

      if (
        cliente.nivelRiesgo === NivelRiesgoCliente.RESTRINGIDO &&
        (evaluacionRiesgo.tieneCarteraVencida || evaluacionRiesgo.superaCupo)
      ) {
        const motivoExcepcion = input.motivoExcepcionRiesgo?.trim() || '';
        if (!input.confirmacionRiesgo || motivoExcepcion.length < 5) {
          throw new AppError(
            `El cliente "${cliente.nombre}" es RESTRINGIDO y presenta ${
              evaluacionRiesgo.tieneCarteraVencida ? 'cartera vencida' : 'exceso de cupo de crédito'
            }. Requiere confirmación explícita y motivo justificativo para auditoría.`,
            422,
            'RESTRICTED_CLIENT_CONFIRMATION_REQUIRED',
            evaluacionRiesgo,
          );
        }
      }

      fechaVencimiento =
        fechaVencManual ?? sumarDiasUtc(sesionCaja.fechaOperativa, cliente.diasPlazoDefecto);
    }

    const consecutivo = await generarSiguienteConsecutivo(tx, 'VENTA');
    const ventaId = crypto.randomUUID();

    // Descontar stock de cada línea primero y capturar costoUnitarioPromedioHistorico exacto
    const lineasConCostoHistorico: Array<{
      productoId: string;
      cantidadBultos: Decimal;
      precioUnitario: Decimal;
      descuento: Decimal;
      subtotal: Decimal;
      costoUnitarioPromedioHistorico: Decimal;
    }> = [];

    for (const linea of preLineas) {
      const { costoUnitarioSalida } = await aplicarSalidaInventario(tx, {
        productoId: linea.productoId,
        tipo: TipoMovimientoInventario.VENTA,
        cantidadBultos: linea.cantidadBultos,
        origenTipo: 'VENTA',
        origenId: ventaId,
        usuarioId: ctx.usuarioId,
        observaciones: `Salida por venta ${consecutivo} (${cliente.nombre})`,
      });

      lineasConCostoHistorico.push({
        ...linea,
        costoUnitarioPromedioHistorico: costoUnitarioSalida,
      });
    }

    const venta = await tx.venta.create({
      data: {
        id: ventaId,
        consecutivo,
        fechaOperativa: sesionCaja.fechaOperativa,
        clienteId: cliente.id,
        vendedorReferencia: input.vendedorReferencia?.trim() || null,
        modalidadPago: input.modalidadPago,
        medioPagoInicial:
          abonoInicial.gt(0) || input.modalidadPago === ModalidadPago.CONTADO
            ? input.medioPagoInicial!
            : null,
        referenciaPago: input.referenciaPago?.trim() || null,
        fechaVencimiento,
        subtotal: round2(subtotalBruto),
        descuentoTotal: round2(descuentoTotal),
        total: round2(totalVenta),
        abonoInicial: round2(abonoInicial),
        saldoPendiente: round2(saldoPendiente),
        estado: EstadoVenta.ACTIVA,
        observaciones: input.observaciones?.trim() || null,
        usuarioId: ctx.usuarioId,
        detalles: {
          create: lineasConCostoHistorico.map((l) => ({
            productoId: l.productoId,
            cantidadBultos: round2(l.cantidadBultos),
            cantidadDevuelta: '0.00',
            precioUnitario: round2(l.precioUnitario),
            descuento: round2(l.descuento),
            subtotal: round2(l.subtotal),
            costoUnitarioPromedioHistorico: round2(l.costoUnitarioPromedioHistorico),
          })),
        },
      },
    });

    if (abonoInicial.gt(0)) {
      await registrarMovimientoCaja(tx, {
        sesionCaja,
        tipo: TipoMovimientoCaja.INGRESO,
        naturaleza: NaturalezaMovimientoCaja.VENTA,
        categoria:
          input.modalidadPago === ModalidadPago.CONTADO
            ? 'Venta de Contado'
            : 'Abono Inicial de Venta',
        medioPago: input.medioPagoInicial!,
        monto: abonoInicial,
        referenciaPago: input.referenciaPago || null,
        origenTipo: 'VENTA',
        origenId: venta.id,
        observaciones: `Ingreso por venta ${consecutivo} (${cliente.nombre})`,
        usuarioId: ctx.usuarioId,
      });
    }

    if (saldoPendiente.gt(0)) {
      const nuevoSaldoCliente = toDecimal(cliente.saldoPorCobrar).plus(saldoPendiente);
      await tx.cliente.update({
        where: { id: cliente.id },
        data: { saldoPorCobrar: round2(nuevoSaldoCliente) },
      });
    }

    const completa = await tx.venta.findUniqueOrThrow({
      where: { id: venta.id },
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
        usuario: { select: { id: true, username: true, nombre: true } },
        detalles: {
          include: {
            producto: { select: { id: true, nombre: true, variedad: true, tipo: true } },
          },
        },
      },
    });

    const serializada = serializarVenta(completa, sesionCaja.fechaOperativa);
    const motivoAuditoria = input.motivoExcepcionRiesgo?.trim()
      ? `Venta ${consecutivo} [EXCEPCIÓN CLIENTE RESTRINGIDO: ${input.motivoExcepcionRiesgo.trim()}]`
      : input.observaciones?.trim() || `Registro de venta ${consecutivo}`;

    await registrarAuditoria(tx, {
      usuarioId: ctx.usuarioId,
      entidad: 'Venta',
      entidadId: venta.id,
      accion: AccionAuditoria.CREAR,
      valorNuevo: {
        ...serializada,
        ...(evaluacionRiesgo ? { evaluacionRiesgo } : {}),
      },
      motivo: motivoAuditoria,
      ipOrigen: ctx.ipOrigen,
    });

    return serializada;
  });
}

export async function registrarDevolucionVenta(
  prisma: PrismaClient,
  input: z.infer<typeof crearDevolucionVentaSchema>,
  ctx: { usuarioId: string; ipOrigen?: string | null },
) {
  const vistos = new Set<string>();
  for (const d of input.detalles) {
    if (vistos.has(d.detalleVentaId)) {
      throw new AppError(
        'No repita la misma línea de venta varias veces en la devolución.',
        422,
        'DUPLICATE_RETURN_LINE',
      );
    }
    vistos.add(d.detalleVentaId);
  }

  return prisma.$transaction(async (tx) => {
    const sesionCaja = await obtenerSesionAbiertaOrThrow(tx);

    await tx.$queryRaw(
      Prisma.sql`SELECT "id" FROM "ventas" WHERE "id" = ${input.ventaId}::uuid FOR UPDATE`,
    );

    const venta = await tx.venta.findUnique({
      where: { id: input.ventaId },
      include: {
        detalles: true,
      },
    });

    if (!venta) {
      throw new NotFoundError('Venta origen no encontrada.');
    }
    if (venta.estado === EstadoVenta.ANULADA) {
      throw new AppError('No se puede devolver sobre una venta ANULADA.', 422, 'SALE_ANNULLED');
    }
    if (venta.estado === EstadoVenta.DEVUELTA_TOTAL) {
      throw new AppError(
        `La venta ${venta.consecutivo} ya fue devuelta en su totalidad.`,
        422,
        'SALE_FULLY_RETURNED',
      );
    }

    await tx.$queryRaw(
      Prisma.sql`SELECT "id" FROM "clientes" WHERE "id" = ${venta.clienteId}::uuid FOR UPDATE`,
    );
    const cliente = await tx.cliente.findUniqueOrThrow({ where: { id: venta.clienteId } });

    const mapaDetallesOrig = new Map(venta.detalles.map((d) => [d.id, d]));
    const productosIds: string[] = [];

    for (const item of input.detalles) {
      const orig = mapaDetallesOrig.get(item.detalleVentaId);
      if (!orig) {
        throw new AppError(
          'Una de las líneas seleccionadas no pertenece a la venta indicada.',
          422,
          'INVALID_SALE_LINE',
        );
      }
      productosIds.push(orig.productoId);
    }

    await bloquearProductosPorIds(tx, productosIds);

    let totalDevuelto = new Decimal(0);
    const lineasDevolucion: Array<{
      detalleOrig: DetalleVenta;
      cantidadDevueltaNueva: Decimal;
      nuevaCantidadDevueltaAcumulada: Decimal;
      valorUnitarioDevuelto: Decimal;
      subtotalDevuelto: Decimal;
      costoUnitarioRestaurado: Decimal;
    }> = [];

    for (const item of input.detalles) {
      const orig = mapaDetallesOrig.get(item.detalleVentaId)!;
      const cantVendida = toDecimal(orig.cantidadBultos);
      const cantYaDev = toDecimal(orig.cantidadDevuelta);
      const disponible = cantVendida.minus(cantYaDev);
      const cantNueva = toDecimal(item.cantidadBultos).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);

      if (cantNueva.gt(disponible)) {
        throw new AppError(
          `La cantidad a devolver (${round2(cantNueva)} bultos) supera el disponible por devolver en esa línea (${round2(disponible)} bultos).`,
          422,
          'RETURN_EXCEEDS_SOLD_QTY',
        );
      }

      const subtotalLineaOrig = toDecimal(orig.subtotal);
      const valorUnitarioNeto = subtotalLineaOrig
        .div(cantVendida)
        .toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
      const nuevaAcumulada = cantYaDev.plus(cantNueva);

      // Si completa el 100% de los bultos de la línea, ajustamos el centavo exacto contra el subtotal original
      const yaAcreditadoPrevio = cantYaDev
        .mul(valorUnitarioNeto)
        .toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
      const subtotalDevuelto = nuevaAcumulada.eq(cantVendida)
        ? Decimal.max(0, subtotalLineaOrig.minus(yaAcreditadoPrevio))
        : cantNueva.mul(valorUnitarioNeto).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);

      totalDevuelto = totalDevuelto.plus(subtotalDevuelto);

      lineasDevolucion.push({
        detalleOrig: orig,
        cantidadDevueltaNueva: cantNueva,
        nuevaCantidadDevueltaAcumulada: nuevaAcumulada,
        valorUnitarioDevuelto: valorUnitarioNeto,
        subtotalDevuelto,
        costoUnitarioRestaurado: toDecimal(orig.costoUnitarioPromedioHistorico),
      });
    }

    // Spec §11.3.3: primero compensa saldo pendiente a crédito; el excedente o contado sale de Caja
    const saldoPendienteActual = toDecimal(venta.saldoPendiente);
    const montoAplicadoCartera = Decimal.min(totalDevuelto, saldoPendienteActual);
    const montoReembolsadoCaja = totalDevuelto.minus(montoAplicadoCartera);

    if (montoReembolsadoCaja.gt(0) && !input.medioPagoReembolso) {
      throw new AppError(
        `La devolución requiere reembolsar $${round2(montoReembolsadoCaja)} desde Caja. Especifique el medio de reembolso (EFECTIVO o TRANSFERENCIA).`,
        422,
        'REFUND_PAYMENT_METHOD_REQUIRED',
        { montoReembolsadoCaja: montoReembolsadoCaja.toNumber() },
      );
    }

    const consecutivo = await generarSiguienteConsecutivo(tx, 'DEVOLUCION_VENTA');

    const devolucion = await tx.devolucionVenta.create({
      data: {
        consecutivo,
        fechaOperativa: sesionCaja.fechaOperativa,
        ventaId: venta.id,
        totalDevuelto: round2(totalDevuelto),
        montoAplicadoCartera: round2(montoAplicadoCartera),
        montoReembolsadoCaja: round2(montoReembolsadoCaja),
        medioPagoReembolso: montoReembolsadoCaja.gt(0) ? input.medioPagoReembolso! : null,
        estado: EstadoOperacion.ACTIVA,
        motivo: input.motivo.trim(),
        usuarioId: ctx.usuarioId,
        detalles: {
          create: lineasDevolucion.map((l) => ({
            detalleVentaId: l.detalleOrig.id,
            cantidadBultos: round2(l.cantidadDevueltaNueva),
            valorUnitarioDevuelto: round2(l.valorUnitarioDevuelto),
            subtotalDevuelto: round2(l.subtotalDevuelto),
            costoUnitarioRestaurado: round2(l.costoUnitarioRestaurado),
          })),
        },
      },
    });

    // Actualizar cantidad devuelta por línea y reingresar bultos al costo histórico original
    const nuevasCantidadesPorDetalle = new Map<string, Decimal>();
    for (const l of lineasDevolucion) {
      nuevasCantidadesPorDetalle.set(l.detalleOrig.id, l.nuevaCantidadDevueltaAcumulada);

      await tx.detalleVenta.update({
        where: { id: l.detalleOrig.id },
        data: { cantidadDevuelta: round2(l.nuevaCantidadDevueltaAcumulada) },
      });

      await aplicarEntradaInventario(tx, {
        productoId: l.detalleOrig.productoId,
        tipo: TipoMovimientoInventario.DEVOLUCION_VENTA,
        cantidadBultos: l.cantidadDevueltaNueva,
        costoUnitario: l.costoUnitarioRestaurado,
        origenTipo: 'DEVOLUCION_VENTA',
        origenId: devolucion.id,
        usuarioId: ctx.usuarioId,
        observaciones: `Reingreso por devolución ${consecutivo} (origen ${venta.consecutivo})`,
      });
    }

    const todasDevueltasAl100 = venta.detalles.every((d) => {
      const acumulada = nuevasCantidadesPorDetalle.get(d.id) ?? toDecimal(d.cantidadDevuelta);
      return acumulada.eq(toDecimal(d.cantidadBultos));
    });

    await tx.venta.update({
      where: { id: venta.id },
      data: {
        saldoPendiente: round2(saldoPendienteActual.minus(montoAplicadoCartera)),
        estado: todasDevueltasAl100 ? EstadoVenta.DEVUELTA_TOTAL : EstadoVenta.DEVUELTA_PARCIAL,
      },
    });

    if (montoAplicadoCartera.gt(0)) {
      const nuevoSaldoCliente = Decimal.max(
        0,
        toDecimal(cliente.saldoPorCobrar).minus(montoAplicadoCartera),
      );
      await tx.cliente.update({
        where: { id: cliente.id },
        data: { saldoPorCobrar: round2(nuevoSaldoCliente) },
      });
    }

    if (montoReembolsadoCaja.gt(0)) {
      await registrarMovimientoCaja(tx, {
        sesionCaja,
        tipo: TipoMovimientoCaja.EGRESO,
        naturaleza: NaturalezaMovimientoCaja.REEMBOLSO_DEVOLUCION,
        categoria: 'Reembolso por Devolución de Venta',
        medioPago: input.medioPagoReembolso!,
        monto: montoReembolsadoCaja,
        referenciaPago: input.referenciaReembolso || null,
        origenTipo: 'DEVOLUCION_VENTA',
        origenId: devolucion.id,
        observaciones: `Reembolso nota ${consecutivo} (venta ${venta.consecutivo})`,
        usuarioId: ctx.usuarioId,
      });
    }

    const completa = await tx.devolucionVenta.findUniqueOrThrow({
      where: { id: devolucion.id },
      include: {
        venta: {
          select: {
            id: true,
            consecutivo: true,
            cliente: { select: { id: true, nombre: true } },
          },
        },
        usuario: { select: { id: true, username: true, nombre: true } },
        detalles: {
          include: {
            detalleVenta: {
              include: {
                producto: { select: { id: true, nombre: true, variedad: true } },
              },
            },
          },
        },
      },
    });

    const serializada = serializarDevolucionVenta(completa);

    await registrarAuditoria(tx, {
      usuarioId: ctx.usuarioId,
      entidad: 'DevolucionVenta',
      entidadId: devolucion.id,
      accion: AccionAuditoria.DEVOLVER,
      valorNuevo: serializada,
      motivo: input.motivo.trim(),
      ipOrigen: ctx.ipOrigen,
    });

    return serializada;
  });
}

export async function anularVenta(
  prisma: PrismaClient,
  ventaId: string,
  motivo: string,
  ctx: { usuarioId: string; ipOrigen?: string | null },
) {
  return prisma.$transaction(async (tx) => {
    const sesionAbierta = await obtenerSesionAbiertaOrThrow(tx);

    await tx.$queryRaw(
      Prisma.sql`SELECT "id" FROM "ventas" WHERE "id" = ${ventaId}::uuid FOR UPDATE`,
    );

    const antes = await tx.venta.findUnique({
      where: { id: ventaId },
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
        usuario: { select: { id: true, username: true, nombre: true } },
        detalles: {
          include: {
            producto: { select: { id: true, nombre: true, variedad: true, tipo: true } },
          },
        },
      },
    });

    if (!antes) {
      throw new NotFoundError('Venta no encontrada.');
    }
    if (antes.estado === EstadoVenta.ANULADA) {
      throw new AppError(
        `La venta ${antes.consecutivo} ya se encuentra ANULADA.`,
        422,
        'ALREADY_ANNULLED',
      );
    }

    // Spec v1.4 §21.2.2: bloquear si tiene abonos (RC) o devoluciones (DV) activas
    const [devolucionesActivas, abonosActivos] = await Promise.all([
      tx.devolucionVenta.count({
        where: { ventaId, estado: EstadoOperacion.ACTIVA },
      }),
      tx.aplicacionAbonoCliente.count({
        where: { ventaId, abonoCliente: { estado: EstadoOperacion.ACTIVA } },
      }),
    ]);

    if (devolucionesActivas > 0 || abonosActivos > 0) {
      throw new AppError(
        `No se puede anular la venta ${antes.consecutivo} porque tiene ${abonosActivos} abono(s) y ${devolucionesActivas} devolución(es) activas asociadas. Anule primero dichos documentos dependientes.`,
        422,
        'HAS_ACTIVE_DEPENDENTS',
      );
    }

    await tx.$queryRaw(
      Prisma.sql`SELECT "id" FROM "clientes" WHERE "id" = ${antes.clienteId}::uuid FOR UPDATE`,
    );
    const cliente = await tx.cliente.findUniqueOrThrow({ where: { id: antes.clienteId } });

    await bloquearProductosPorIds(
      tx,
      antes.detalles.map((d) => d.productoId),
    );

    for (const det of antes.detalles) {
      await reversarSalidaInventarioPorAnulacion(tx, {
        productoId: det.productoId,
        cantidadBultos: det.cantidadBultos,
        costoUnitarioHistoricoSalida: det.costoUnitarioPromedioHistorico,
        origenTipo: 'VENTA',
        origenId: antes.id,
        usuarioId: ctx.usuarioId,
        observaciones: `Reingreso por anulación de venta ${antes.consecutivo}: ${motivo.trim()}`,
      });
    }

    const saldoPendienteOrig = toDecimal(antes.saldoPendiente);
    if (saldoPendienteOrig.gt(0)) {
      const nuevoSaldoCliente = Decimal.max(
        0,
        toDecimal(cliente.saldoPorCobrar).minus(saldoPendienteOrig),
      );
      await tx.cliente.update({
        where: { id: cliente.id },
        data: { saldoPorCobrar: round2(nuevoSaldoCliente) },
      });
    }

    await reversarMovimientosCajaPorOrigen(tx, {
      sesionAbierta,
      origenTipo: 'VENTA',
      origenId: antes.id,
      motivo,
      usuarioId: ctx.usuarioId,
    });

    const despues = await tx.venta.update({
      where: { id: ventaId },
      data: {
        estado: EstadoVenta.ANULADA,
        saldoPendiente: '0.00',
        observaciones: antes.observaciones
          ? `${antes.observaciones} | ANULADA: ${motivo.trim()}`
          : `ANULADA: ${motivo.trim()}`,
      },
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
        usuario: { select: { id: true, username: true, nombre: true } },
        detalles: {
          include: {
            producto: { select: { id: true, nombre: true, variedad: true, tipo: true } },
          },
        },
      },
    });

    const serialAntes = serializarVenta(antes);
    const serialDespues = serializarVenta(despues);

    await registrarAuditoria(tx, {
      usuarioId: ctx.usuarioId,
      entidad: 'Venta',
      entidadId: ventaId,
      accion: AccionAuditoria.ANULAR,
      valorAnterior: serialAntes,
      valorNuevo: serialDespues,
      motivo: motivo.trim(),
      ipOrigen: ctx.ipOrigen,
    });

    return serialDespues;
  });
}

export async function anularDevolucionVenta(
  prisma: PrismaClient,
  devolucionId: string,
  motivo: string,
  ctx: { usuarioId: string; ipOrigen?: string | null },
) {
  return prisma.$transaction(async (tx) => {
    const sesionAbierta = await obtenerSesionAbiertaOrThrow(tx);

    await tx.$queryRaw(
      Prisma.sql`SELECT "id" FROM "devoluciones_venta" WHERE "id" = ${devolucionId}::uuid FOR UPDATE`,
    );

    const antes = await tx.devolucionVenta.findUnique({
      where: { id: devolucionId },
      include: {
        venta: {
          select: {
            id: true,
            consecutivo: true,
            clienteId: true,
            cliente: { select: { id: true, nombre: true } },
          },
        },
        usuario: { select: { id: true, username: true, nombre: true } },
        detalles: {
          include: {
            detalleVenta: {
              include: {
                producto: { select: { id: true, nombre: true, variedad: true } },
              },
            },
          },
        },
      },
    });

    if (!antes) {
      throw new NotFoundError('Nota de devolución no encontrada.');
    }
    if (antes.estado === EstadoOperacion.ANULADA) {
      throw new AppError(
        `La devolución ${antes.consecutivo} ya se encuentra ANULADA.`,
        422,
        'ALREADY_ANNULLED',
      );
    }

    await tx.$queryRaw(
      Prisma.sql`SELECT "id" FROM "ventas" WHERE "id" = ${antes.ventaId}::uuid FOR UPDATE`,
    );
    const venta = await tx.venta.findUniqueOrThrow({
      where: { id: antes.ventaId },
      include: { detalles: true },
    });

    await tx.$queryRaw(
      Prisma.sql`SELECT "id" FROM "clientes" WHERE "id" = ${venta.clienteId}::uuid FOR UPDATE`,
    );
    const cliente = await tx.cliente.findUniqueOrThrow({ where: { id: venta.clienteId } });

    await bloquearProductosPorIds(
      tx,
      antes.detalles.map((d) => d.detalleVenta.productoId),
    );

    // 1. Retirar del inventario los bultos que habían reingresado por devolución
    const nuevasDevueltasMapa = new Map<string, Decimal>();
    for (const detDev of antes.detalles) {
      await reversarEntradaInventarioPorAnulacion(tx, {
        productoId: detDev.detalleVenta.productoId,
        cantidadBultos: detDev.cantidadBultos,
        costoUnitarioOriginal: detDev.costoUnitarioRestaurado,
        origenTipo: 'DEVOLUCION_VENTA',
        origenId: antes.id,
        usuarioId: ctx.usuarioId,
        observaciones: `Retiro por anulación de devolución ${antes.consecutivo}: ${motivo.trim()}`,
      });

      const cantRestanteDev = Decimal.max(
        0,
        toDecimal(detDev.detalleVenta.cantidadDevuelta).minus(toDecimal(detDev.cantidadBultos)),
      );
      nuevasDevueltasMapa.set(detDev.detalleVentaId, cantRestanteDev);

      await tx.detalleVenta.update({
        where: { id: detDev.detalleVentaId },
        data: { cantidadDevuelta: round2(cantRestanteDev) },
      });
    }

    const tieneAlgunaDevolucionRestante = venta.detalles.some((d) => {
      const actual = nuevasDevueltasMapa.get(d.id) ?? toDecimal(d.cantidadDevuelta);
      return actual.gt(0);
    });

    const carteraRestaurar = toDecimal(antes.montoAplicadoCartera);
    await tx.venta.update({
      where: { id: venta.id },
      data: {
        saldoPendiente: round2(toDecimal(venta.saldoPendiente).plus(carteraRestaurar)),
        estado: tieneAlgunaDevolucionRestante ? EstadoVenta.DEVUELTA_PARCIAL : EstadoVenta.ACTIVA,
      },
    });

    if (carteraRestaurar.gt(0)) {
      await tx.cliente.update({
        where: { id: cliente.id },
        data: {
          saldoPorCobrar: round2(toDecimal(cliente.saldoPorCobrar).plus(carteraRestaurar)),
        },
      });
    }

    await reversarMovimientosCajaPorOrigen(tx, {
      sesionAbierta,
      origenTipo: 'DEVOLUCION_VENTA',
      origenId: antes.id,
      motivo,
      usuarioId: ctx.usuarioId,
    });

    const despues = await tx.devolucionVenta.update({
      where: { id: devolucionId },
      data: {
        estado: EstadoOperacion.ANULADA,
        motivo: `${antes.motivo} | ANULADA: ${motivo.trim()}`,
      },
      include: {
        venta: {
          select: {
            id: true,
            consecutivo: true,
            cliente: { select: { id: true, nombre: true } },
          },
        },
        usuario: { select: { id: true, username: true, nombre: true } },
        detalles: {
          include: {
            detalleVenta: {
              include: {
                producto: { select: { id: true, nombre: true, variedad: true } },
              },
            },
          },
        },
      },
    });

    const serialAntes = serializarDevolucionVenta(antes);
    const serialDespues = serializarDevolucionVenta(despues);

    await registrarAuditoria(tx, {
      usuarioId: ctx.usuarioId,
      entidad: 'DevolucionVenta',
      entidadId: devolucionId,
      accion: AccionAuditoria.ANULAR,
      valorAnterior: serialAntes,
      valorNuevo: serialDespues,
      motivo: motivo.trim(),
      ipOrigen: ctx.ipOrigen,
    });

    return serialDespues;
  });
}

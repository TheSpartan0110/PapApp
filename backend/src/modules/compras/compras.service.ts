import {
  AccionAuditoria,
  Compra,
  DetalleCompra,
  EstadoCompra,
  EstadoOperacion,
  ModalidadPago,
  MovimientoCaja,
  NaturalezaMovimientoCaja,
  Prisma,
  PrismaClient,
  TipoMovimientoCaja,
  TipoMovimientoInventario,
} from '@prisma/client';
import { Decimal } from 'decimal.js';
import { decimalToNumber, round2, toDecimal } from '../../utils/decimal.js';
import { AppError, NotFoundError } from '../../utils/errors.js';
import { parseFechaOperativa, serializarFechaOperativa } from '../../utils/fechas.js';
import { registrarAuditoria } from '../auditoria/auditoria.service.js';
import {
  obtenerSesionAbiertaOrThrow,
  registrarMovimientoCaja,
  reversarMovimientosCajaPorOrigen,
  serializarMovimientoCaja,
} from '../caja/caja.service.js';
import { generarSiguienteConsecutivo } from '../configuracion/configuracion.service.js';
import {
  aplicarEntradaInventario,
  bloquearProductosPorIds,
  reversarEntradaInventarioPorAnulacion,
} from '../inventario/inventario.service.js';
import { RubroCostoCompra, crearCompraSchema, pagarCostoAdicionalSchema } from './compras.schemas.js';
import { z } from 'zod';

const ETIQUETA_RUBRO: Record<RubroCostoCompra, string> = {
  LAVADA: 'Costo Lavada (Compra)',
  FLETE: 'Costo Flete (Compra)',
  DESCARGUE: 'Costo Descargue (Compra)',
};

export function serializarCompra(
  c: Compra & {
    proveedor?: { id: string; nombre: string; documento: string | null } | null;
    usuario?: { id: string; username: string; nombre: string } | null;
    detalles?: Array<
      DetalleCompra & {
        producto?: { id: string; nombre: string; variedad: string; tipo: string } | null;
      }
    >;
  },
  movimientosCajaAsociados?: Array<
    MovimientoCaja & { usuario?: { id: string; username: string; nombre: string } | null }
  >,
) {
  const costoLavada = toDecimal(c.costoLavada);
  const costoLavadaPagado = toDecimal(c.costoLavadaPagado);
  const costoFlete = toDecimal(c.costoFlete);
  const costoFletePagado = toDecimal(c.costoFletePagado);
  const costoDescargue = toDecimal(c.costoDescargue);
  const costoDescarguePagado = toDecimal(c.costoDescarguePagado);

  const costoLavadaPendiente = costoLavada.minus(costoLavadaPagado);
  const costoFletePendiente = costoFlete.minus(costoFletePagado);
  const costoDescarguePendiente = costoDescargue.minus(costoDescarguePagado);
  const totalCostosAdicionales = costoLavada.plus(costoFlete).plus(costoDescargue);
  const totalCostosAdicionalesPendientes = costoLavadaPendiente
    .plus(costoFletePendiente)
    .plus(costoDescarguePendiente);

  return {
    id: c.id,
    consecutivo: c.consecutivo,
    fecha: c.fecha,
    fechaOperativa: serializarFechaOperativa(c.fechaOperativa),
    proveedorId: c.proveedorId,
    proveedor: c.proveedor ?? null,
    modalidadPago: c.modalidadPago,
    medioPagoInicial: c.medioPagoInicial,
    fechaVencimiento: serializarFechaOperativa(c.fechaVencimiento),
    totalBultos: decimalToNumber(c.totalBultos),
    subtotalPapa: decimalToNumber(c.subtotalPapa),
    descuentoTotal: decimalToNumber(c.descuentoTotal),
    totalPapaProveedor: decimalToNumber(c.totalPapaProveedor),
    costoLavada: costoLavada.toNumber(),
    costoLavadaPagado: costoLavadaPagado.toNumber(),
    costoLavadaPendiente: costoLavadaPendiente.toNumber(),
    costoFlete: costoFlete.toNumber(),
    costoFletePagado: costoFletePagado.toNumber(),
    costoFletePendiente: costoFletePendiente.toNumber(),
    costoDescargue: costoDescargue.toNumber(),
    costoDescarguePagado: costoDescarguePagado.toNumber(),
    costoDescarguePendiente: costoDescarguePendiente.toNumber(),
    totalCostosAdicionales: totalCostosAdicionales.toNumber(),
    totalCostosAdicionalesPendientes: totalCostosAdicionalesPendientes.toNumber(),
    totalCostoIntegral: decimalToNumber(c.totalCostoIntegral),
    abonoInicialProveedor: decimalToNumber(c.abonoInicialProveedor),
    saldoPendienteProveedor: decimalToNumber(c.saldoPendienteProveedor),
    estado: c.estado,
    observaciones: c.observaciones,
    usuarioId: c.usuarioId,
    usuario: c.usuario ?? null,
    detalles: (c.detalles ?? []).map((d) => ({
      id: d.id,
      productoId: d.productoId,
      producto: d.producto ?? null,
      cantidadBultos: decimalToNumber(d.cantidadBultos),
      precioUnitarioPapa: decimalToNumber(d.precioUnitarioPapa),
      descuento: decimalToNumber(d.descuento),
      subtotalNetoPapa: decimalToNumber(d.subtotalNetoPapa),
      costoAdicionalProrrateado: decimalToNumber(d.costoAdicionalProrrateado),
      costoUnitarioIntegral: decimalToNumber(d.costoUnitarioIntegral),
    })),
    ...(movimientosCajaAsociados
      ? { movimientosCaja: movimientosCajaAsociados.map(serializarMovimientoCaja) }
      : {}),
  };
}

export async function registrarCompra(
  prisma: PrismaClient,
  input: z.infer<typeof crearCompraSchema>,
  ctx: { usuarioId: string; ipOrigen?: string | null },
) {
  // Evitar líneas duplicadas del mismo producto en una misma compra
  const setProductos = new Set<string>();
  for (const det of input.detalles) {
    if (setProductos.has(det.productoId)) {
      throw new AppError(
        'No repita el mismo producto en varias líneas de la compra; consolide la cantidad en una sola línea.',
        422,
        'DUPLICATE_PRODUCT_LINE',
      );
    }
    setProductos.add(det.productoId);
  }

  let fechaVencimientoDate: Date | null = null;
  if (input.fechaVencimiento) {
    try {
      fechaVencimientoDate = parseFechaOperativa(input.fechaVencimiento);
    } catch (err) {
      throw new AppError(
        err instanceof Error ? err.message : 'Fecha de vencimiento inválida',
        422,
        'INVALID_DUE_DATE',
      );
    }
  }

  return prisma.$transaction(async (tx) => {
    // 1. Exigir sesión de caja ABIERTA (Spec v1.4 §14.2)
    let sesionCaja = await obtenerSesionAbiertaOrThrow(tx);

    // 2. Bloquear proveedor y productos involucrados
    await tx.$queryRaw(
      Prisma.sql`SELECT "id" FROM "proveedores" WHERE "id" = ${input.proveedorId}::uuid FOR UPDATE`,
    );
    const proveedor = await tx.proveedor.findUnique({ where: { id: input.proveedorId } });
    if (!proveedor) {
      throw new NotFoundError('Proveedor no encontrado.');
    }
    if (!proveedor.activo) {
      throw new AppError(
        `El proveedor "${proveedor.nombre}" está inactivo y no admite nuevas compras.`,
        422,
        'INACTIVE_SUPPLIER',
      );
    }

    const mapaProductos = await bloquearProductosPorIds(
      tx,
      input.detalles.map((d) => d.productoId),
    );
    for (const prod of mapaProductos.values()) {
      if (!prod.activo) {
        throw new AppError(
          `El producto "${prod.nombre}" está inactivo y no puede comprarse.`,
          422,
          'INACTIVE_PRODUCT',
        );
      }
    }

    // 3. Cálculos exactos de papa y prorrateo de costos adicionales por volumen (Spec §10.3)
    const costoLavada = toDecimal(input.costoLavada).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
    const costoFlete = toDecimal(input.costoFlete).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
    const costoDescargue = toDecimal(input.costoDescargue).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
    const totalCostosAdicionales = costoLavada.plus(costoFlete).plus(costoDescargue);

    let totalBultos = new Decimal(0);
    let subtotalBrutoPapa = new Decimal(0);
    let descuentoTotal = new Decimal(0);

    const preLineas = input.detalles.map((det) => {
      const cantidad = toDecimal(det.cantidadBultos).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
      const precioUnitario = toDecimal(det.precioUnitarioPapa).toDecimalPlaces(
        2,
        Decimal.ROUND_HALF_UP,
      );
      const descuento = toDecimal(det.descuento).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
      const brutoLinea = cantidad.mul(precioUnitario).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);

      if (descuento.gt(brutoLinea)) {
        const prod = mapaProductos.get(det.productoId)!;
        throw new AppError(
          `El descuento ($${round2(descuento)}) supera el valor bruto de la línea para "${prod.nombre}" ($${round2(brutoLinea)}).`,
          422,
          'DISCOUNT_EXCEEDS_SUBTOTAL',
        );
      }

      const subtotalNetoPapa = brutoLinea.minus(descuento);
      totalBultos = totalBultos.plus(cantidad);
      subtotalBrutoPapa = subtotalBrutoPapa.plus(brutoLinea);
      descuentoTotal = descuentoTotal.plus(descuento);

      return {
        productoId: det.productoId,
        cantidadBultos: cantidad,
        precioUnitarioPapa: precioUnitario,
        descuento,
        subtotalNetoPapa,
      };
    });

    const totalPapaProveedor = subtotalBrutoPapa.minus(descuentoTotal);
    const totalCostoIntegral = totalPapaProveedor.plus(totalCostosAdicionales);

    // Prorrateo proporcional por cantidad de bultos ajustando centavo residual en la última línea
    let acumuladoProrrateo = new Decimal(0);
    const lineasCalculadas = preLineas.map((linea, idx) => {
      const esUltima = idx === preLineas.length - 1;
      const prorrateado = esUltima
        ? totalCostosAdicionales.minus(acumuladoProrrateo)
        : totalCostosAdicionales
            .mul(linea.cantidadBultos)
            .div(totalBultos)
            .toDecimalPlaces(2, Decimal.ROUND_HALF_UP);

      acumuladoProrrateo = acumuladoProrrateo.plus(prorrateado);

      const costoTotalLinea = linea.subtotalNetoPapa.plus(prorrateado);
      const costoUnitarioIntegral = costoTotalLinea
        .div(linea.cantidadBultos)
        .toDecimalPlaces(2, Decimal.ROUND_HALF_UP);

      return {
        ...linea,
        costoAdicionalProrrateado: prorrateado,
        costoUnitarioIntegral,
      };
    });

    // 4. Validar abono/saldo frente al proveedor
    let abonoInicial = new Decimal(0);
    let saldoPendiente = new Decimal(0);

    if (input.modalidadPago === ModalidadPago.CONTADO) {
      abonoInicial = totalPapaProveedor;
      saldoPendiente = new Decimal(0);
    } else {
      abonoInicial = toDecimal(input.abonoInicialProveedor).toDecimalPlaces(
        2,
        Decimal.ROUND_HALF_UP,
      );
      if (abonoInicial.gt(totalPapaProveedor)) {
        throw new AppError(
          `El abono inicial ($${round2(abonoInicial)}) no puede superar el total a pagar al proveedor ($${round2(totalPapaProveedor)}).`,
          422,
          'INITIAL_PAYMENT_EXCEEDS_TOTAL',
        );
      }
      if (abonoInicial.eq(totalPapaProveedor) && totalPapaProveedor.gt(0)) {
        throw new AppError(
          'Si paga el 100% al proveedor en el acto, seleccione modalidad CONTADO.',
          422,
          'USE_CASH_MODALITY',
        );
      }
      saldoPendiente = totalPapaProveedor.minus(abonoInicial);
    }

    // 5. Validar pagos inmediatos de costos capitalizables por rubro
    const acumuladosRubro: Record<RubroCostoCompra, Decimal> = {
      LAVADA: new Decimal(0),
      FLETE: new Decimal(0),
      DESCARGUE: new Decimal(0),
    };
    const topeRubro: Record<RubroCostoCompra, Decimal> = {
      LAVADA: costoLavada,
      FLETE: costoFlete,
      DESCARGUE: costoDescargue,
    };

    for (const pago of input.pagosCostosInmediatos) {
      const m = toDecimal(pago.monto).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
      acumuladosRubro[pago.rubro] = acumuladosRubro[pago.rubro].plus(m);
      if (acumuladosRubro[pago.rubro].gt(topeRubro[pago.rubro])) {
        throw new AppError(
          `El pago inmediato del rubro ${pago.rubro} ($${round2(acumuladosRubro[pago.rubro])}) supera el costo registrado en la compra ($${round2(topeRubro[pago.rubro])}).`,
          422,
          'CAPITALIZABLE_COST_OVERPAYMENT',
        );
      }
    }

    const consecutivo = await generarSiguienteConsecutivo(tx, 'COMPRA');

    const compra = await tx.compra.create({
      data: {
        consecutivo,
        fechaOperativa: sesionCaja.fechaOperativa,
        proveedorId: proveedor.id,
        modalidadPago: input.modalidadPago,
        medioPagoInicial:
          abonoInicial.gt(0) || input.modalidadPago === ModalidadPago.CONTADO
            ? input.medioPagoInicial!
            : null,
        fechaVencimiento: input.modalidadPago === ModalidadPago.CREDITO ? fechaVencimientoDate : null,
        totalBultos: round2(totalBultos),
        subtotalPapa: round2(subtotalBrutoPapa),
        descuentoTotal: round2(descuentoTotal),
        totalPapaProveedor: round2(totalPapaProveedor),
        costoLavada: round2(costoLavada),
        costoLavadaPagado: round2(acumuladosRubro.LAVADA),
        costoFlete: round2(costoFlete),
        costoFletePagado: round2(acumuladosRubro.FLETE),
        costoDescargue: round2(costoDescargue),
        costoDescarguePagado: round2(acumuladosRubro.DESCARGUE),
        totalCostoIntegral: round2(totalCostoIntegral),
        abonoInicialProveedor: round2(abonoInicial),
        saldoPendienteProveedor: round2(saldoPendiente),
        estado: EstadoCompra.ACTIVA,
        observaciones: input.observaciones?.trim() || null,
        usuarioId: ctx.usuarioId,
        detalles: {
          create: lineasCalculadas.map((l) => ({
            productoId: l.productoId,
            cantidadBultos: round2(l.cantidadBultos),
            precioUnitarioPapa: round2(l.precioUnitarioPapa),
            descuento: round2(l.descuento),
            subtotalNetoPapa: round2(l.subtotalNetoPapa),
            costoAdicionalProrrateado: round2(l.costoAdicionalProrrateado),
            costoUnitarioIntegral: round2(l.costoUnitarioIntegral),
          })),
        },
      },
    });

    // 6. Ingresar cada línea al inventario valorizada al Costo Unitario Integral
    for (const linea of lineasCalculadas) {
      await aplicarEntradaInventario(tx, {
        productoId: linea.productoId,
        tipo: TipoMovimientoInventario.COMPRA,
        cantidadBultos: linea.cantidadBultos,
        costoUnitario: linea.costoUnitarioIntegral,
        origenTipo: 'COMPRA',
        origenId: compra.id,
        usuarioId: ctx.usuarioId,
        observaciones: `Entrada por compra ${consecutivo} (${proveedor.nombre})`,
      });
    }

    // 7. Movimientos monetarios: pago al proveedor y/o cuenta por pagar
    if (abonoInicial.gt(0)) {
      const resMov = await registrarMovimientoCaja(tx, {
        sesionCaja,
        tipo: TipoMovimientoCaja.EGRESO,
        naturaleza: NaturalezaMovimientoCaja.COMPRA_PROVEEDOR,
        categoria:
          input.modalidadPago === ModalidadPago.CONTADO
            ? 'Compra de Contado'
            : 'Abono Inicial Compra a Crédito',
        medioPago: input.medioPagoInicial!,
        monto: abonoInicial,
        referenciaPago: input.referenciaPagoInicial || null,
        origenTipo: 'COMPRA',
        origenId: compra.id,
        observaciones: `Pago a proveedor ${proveedor.nombre} (${consecutivo})`,
        usuarioId: ctx.usuarioId,
      });
      sesionCaja = resMov.sesionActualizada;
    }

    if (saldoPendiente.gt(0)) {
      const nuevoSaldoProv = toDecimal(proveedor.saldoPorPagar).plus(saldoPendiente);
      await tx.proveedor.update({
        where: { id: proveedor.id },
        data: { saldoPorPagar: round2(nuevoSaldoProv) },
      });
    }

    // 8. Desembolsos inmediatos de Lavada / Flete / Descargue (COSTO_CAPITALIZABLE_COMPRA)
    for (const pago of input.pagosCostosInmediatos) {
      const resCosto = await registrarMovimientoCaja(tx, {
        sesionCaja,
        tipo: TipoMovimientoCaja.EGRESO,
        naturaleza: NaturalezaMovimientoCaja.COSTO_CAPITALIZABLE_COMPRA,
        categoria: ETIQUETA_RUBRO[pago.rubro],
        medioPago: pago.medioPago,
        monto: pago.monto,
        referenciaPago: pago.referenciaPago || null,
        origenTipo: 'COMPRA',
        origenId: compra.id,
        rubroCostoCompra: pago.rubro,
        observaciones: `Desembolso de ${pago.rubro.toLowerCase()} vinculado a ${consecutivo}`,
        usuarioId: ctx.usuarioId,
      });
      sesionCaja = resCosto.sesionActualizada;
    }

    const completa = await tx.compra.findUniqueOrThrow({
      where: { id: compra.id },
      include: {
        proveedor: { select: { id: true, nombre: true, documento: true } },
        usuario: { select: { id: true, username: true, nombre: true } },
        detalles: {
          include: {
            producto: { select: { id: true, nombre: true, variedad: true, tipo: true } },
          },
        },
      },
    });

    const serializada = serializarCompra(completa);

    await registrarAuditoria(tx, {
      usuarioId: ctx.usuarioId,
      entidad: 'Compra',
      entidadId: compra.id,
      accion: AccionAuditoria.CREAR,
      valorNuevo: serializada,
      motivo: input.observaciones?.trim() || `Registro de compra ${consecutivo}`,
      ipOrigen: ctx.ipOrigen,
    });

    return serializada;
  });
}

/**
 * Desembolsa desde la sesión de caja ABIERTA actual el saldo total o parcial
 * de un costo adicional capitalizable (LAVADA, FLETE o DESCARGUE) de una compra existente,
 * marcándolo como COSTO_CAPITALIZABLE_COMPRA para evitar doble cobro en gastos (Spec §10.3.2).
 */
export async function pagarCostoAdicionalCompra(
  prisma: PrismaClient,
  compraId: string,
  input: z.infer<typeof pagarCostoAdicionalSchema>,
  ctx: { usuarioId: string; ipOrigen?: string | null },
) {
  return prisma.$transaction(async (tx) => {
    const sesionCaja = await obtenerSesionAbiertaOrThrow(tx);

    await tx.$queryRaw(
      Prisma.sql`SELECT "id" FROM "compras" WHERE "id" = ${compraId}::uuid FOR UPDATE`,
    );

    const compraAntes = await tx.compra.findUnique({
      where: { id: compraId },
      include: {
        proveedor: { select: { id: true, nombre: true, documento: true } },
        usuario: { select: { id: true, username: true, nombre: true } },
        detalles: {
          include: {
            producto: { select: { id: true, nombre: true, variedad: true, tipo: true } },
          },
        },
      },
    });

    if (!compraAntes) {
      throw new NotFoundError('Compra no encontrada.');
    }
    if (compraAntes.estado !== EstadoCompra.ACTIVA) {
      throw new AppError('No se pueden pagar rubros de una compra ANULADA.', 422, 'INACTIVE_PURCHASE');
    }

    const monto = toDecimal(input.monto).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);

    let costoTotalRubro: Decimal;
    let pagadoActualRubro: Decimal;
    const updateData: Prisma.CompraUpdateInput = {};

    if (input.rubro === 'LAVADA') {
      costoTotalRubro = toDecimal(compraAntes.costoLavada);
      pagadoActualRubro = toDecimal(compraAntes.costoLavadaPagado);
      updateData.costoLavadaPagado = round2(pagadoActualRubro.plus(monto));
    } else if (input.rubro === 'FLETE') {
      costoTotalRubro = toDecimal(compraAntes.costoFlete);
      pagadoActualRubro = toDecimal(compraAntes.costoFletePagado);
      updateData.costoFletePagado = round2(pagadoActualRubro.plus(monto));
    } else {
      costoTotalRubro = toDecimal(compraAntes.costoDescargue);
      pagadoActualRubro = toDecimal(compraAntes.costoDescarguePagado);
      updateData.costoDescarguePagado = round2(pagadoActualRubro.plus(monto));
    }

    const pendienteActual = costoTotalRubro.minus(pagadoActualRubro);
    if (pendienteActual.lte(0)) {
      throw new AppError(
        `El rubro ${input.rubro} de la compra ${compraAntes.consecutivo} ya está pagado en su totalidad.`,
        422,
        'CAPITALIZABLE_COST_ALREADY_PAID',
      );
    }

    if (monto.gt(pendienteActual)) {
      throw new AppError(
        `El monto a pagar ($${round2(monto)}) supera el saldo pendiente de ${input.rubro} ($${round2(pendienteActual)}) en ${compraAntes.consecutivo}.`,
        422,
        'CAPITALIZABLE_COST_OVERPAYMENT',
      );
    }

    const compraActualizada = await tx.compra.update({
      where: { id: compraId },
      data: updateData,
      include: {
        proveedor: { select: { id: true, nombre: true, documento: true } },
        usuario: { select: { id: true, username: true, nombre: true } },
        detalles: {
          include: {
            producto: { select: { id: true, nombre: true, variedad: true, tipo: true } },
          },
        },
      },
    });

    const { movimiento } = await registrarMovimientoCaja(tx, {
      sesionCaja,
      tipo: TipoMovimientoCaja.EGRESO,
      naturaleza: NaturalezaMovimientoCaja.COSTO_CAPITALIZABLE_COMPRA,
      categoria: ETIQUETA_RUBRO[input.rubro],
      medioPago: input.medioPago,
      monto,
      referenciaPago: input.referenciaPago || null,
      origenTipo: 'COMPRA',
      origenId: compraId,
      rubroCostoCompra: input.rubro,
      observaciones:
        input.observaciones?.trim() ||
        `Pago de ${input.rubro.toLowerCase()} vinculado a compra ${compraAntes.consecutivo}`,
      usuarioId: ctx.usuarioId,
    });

    const serializadaAntes = serializarCompra(compraAntes);
    const serializadaDespues = serializarCompra(compraActualizada);

    await registrarAuditoria(tx, {
      usuarioId: ctx.usuarioId,
      entidad: 'Compra',
      entidadId: compraId,
      accion: AccionAuditoria.ACTUALIZAR,
      valorAnterior: serializadaAntes,
      valorNuevo: serializadaDespues,
      motivo:
        input.observaciones?.trim() ||
        `Desembolso de rubro capitalizable ${input.rubro} ($${round2(monto)}) en ${compraAntes.consecutivo}`,
      ipOrigen: ctx.ipOrigen,
    });

    return {
      compra: serializadaDespues,
      movimientoCaja: serializarMovimientoCaja(movimiento),
    };
  });
}

export async function anularCompra(
  prisma: PrismaClient,
  compraId: string,
  motivo: string,
  ctx: { usuarioId: string; ipOrigen?: string | null },
) {
  return prisma.$transaction(async (tx) => {
    const sesionAbierta = await obtenerSesionAbiertaOrThrow(tx);

    await tx.$queryRaw(
      Prisma.sql`SELECT "id" FROM "compras" WHERE "id" = ${compraId}::uuid FOR UPDATE`,
    );

    const compraAntes = await tx.compra.findUnique({
      where: { id: compraId },
      include: {
        proveedor: { select: { id: true, nombre: true, documento: true } },
        usuario: { select: { id: true, username: true, nombre: true } },
        detalles: {
          include: {
            producto: { select: { id: true, nombre: true, variedad: true, tipo: true } },
          },
        },
      },
    });

    if (!compraAntes) {
      throw new NotFoundError('Compra no encontrada.');
    }
    if (compraAntes.estado === EstadoCompra.ANULADA) {
      throw new AppError(
        `La compra ${compraAntes.consecutivo} ya fue anulada previamente.`,
        422,
        'ALREADY_ANNULLED',
      );
    }

    // Spec v1.4 §21.2.2: bloquear anulación si tiene comprobantes de pago (CE) activos asociados
    const pagosActivos = await tx.aplicacionPagoProveedor.count({
      where: {
        compraId,
        pagoProveedor: { estado: EstadoOperacion.ACTIVA },
      },
    });
    if (pagosActivos > 0) {
      throw new AppError(
        `No se puede anular la compra ${compraAntes.consecutivo} porque tiene ${pagosActivos} pago(s) a proveedor (CE) activos aplicados. Anule primero dichos pagos.`,
        422,
        'HAS_ACTIVE_DEPENDENTS',
      );
    }

    await tx.$queryRaw(
      Prisma.sql`SELECT "id" FROM "proveedores" WHERE "id" = ${compraAntes.proveedorId}::uuid FOR UPDATE`,
    );
    const proveedor = await tx.proveedor.findUniqueOrThrow({
      where: { id: compraAntes.proveedorId },
    });

    await bloquearProductosPorIds(
      tx,
      compraAntes.detalles.map((d) => d.productoId),
    );

    // 1. Retirar los bultos comprados validando stock y valor remanente no negativo
    for (const det of compraAntes.detalles) {
      await reversarEntradaInventarioPorAnulacion(tx, {
        productoId: det.productoId,
        cantidadBultos: det.cantidadBultos,
        costoUnitarioOriginal: det.costoUnitarioIntegral,
        origenTipo: 'COMPRA',
        origenId: compraAntes.id,
        usuarioId: ctx.usuarioId,
        observaciones: `Retiro por anulación de compra ${compraAntes.consecutivo}: ${motivo.trim()}`,
      });
    }

    // 2. Descontar saldo pendiente al proveedor si era compra a crédito
    const saldoPendienteOrig = toDecimal(compraAntes.saldoPendienteProveedor);
    if (saldoPendienteOrig.gt(0)) {
      const nuevoSaldoProv = Decimal.max(
        0,
        toDecimal(proveedor.saldoPorPagar).minus(saldoPendienteOrig),
      );
      await tx.proveedor.update({
        where: { id: proveedor.id },
        data: { saldoPorPagar: round2(nuevoSaldoProv) },
      });
    }

    // 3. Reversar movimientos de caja asociados (pago proveedor + rubros capitalizables desembolsados)
    await reversarMovimientosCajaPorOrigen(tx, {
      sesionAbierta,
      origenTipo: 'COMPRA',
      origenId: compraAntes.id,
      motivo,
      usuarioId: ctx.usuarioId,
    });

    const compraDespues = await tx.compra.update({
      where: { id: compraId },
      data: {
        estado: EstadoCompra.ANULADA,
        saldoPendienteProveedor: '0.00',
        observaciones: compraAntes.observaciones
          ? `${compraAntes.observaciones} | ANULADA: ${motivo.trim()}`
          : `ANULADA: ${motivo.trim()}`,
      },
      include: {
        proveedor: { select: { id: true, nombre: true, documento: true } },
        usuario: { select: { id: true, username: true, nombre: true } },
        detalles: {
          include: {
            producto: { select: { id: true, nombre: true, variedad: true, tipo: true } },
          },
        },
      },
    });

    const serialAntes = serializarCompra(compraAntes);
    const serialDespues = serializarCompra(compraDespues);

    await registrarAuditoria(tx, {
      usuarioId: ctx.usuarioId,
      entidad: 'Compra',
      entidadId: compraId,
      accion: AccionAuditoria.ANULAR,
      valorAnterior: serialAntes,
      valorNuevo: serialDespues,
      motivo: motivo.trim(),
      ipOrigen: ctx.ipOrigen,
    });

    return serialDespues;
  });
}

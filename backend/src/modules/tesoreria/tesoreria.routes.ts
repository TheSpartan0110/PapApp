import type { FastifyInstance } from 'fastify';
import type { Prisma } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../../config/prisma.js';
import { authenticate } from '../../plugins/auth.js';
import { AppError } from '../../plugins/errorHandler.js';
import { D, roundMoney } from '../../utils/decimal.js';
import { parseFechaOperativa } from '../../utils/fecha.js';
import { generarConsecutivo } from '../../utils/consecutivo.js';
import { registrarAuditoria } from '../auditoria/auditoria.service.js';
import { registrarMovimientoCaja, revertirMovimientosCajaDeDocumento } from '../../services/caja.service.js';

const abonoClienteSchema = z.object({
  fechaOperativa: z.string().optional(),
  terceroClienteId: z.coerce.number().int().positive(),
  montoRecibido: z.coerce.number().min(0),
  descuentoProntoPago: z.coerce.number().min(0).default(0),
  medioPago: z.enum(['EFECTIVO', 'TRANSFERENCIA']).default('EFECTIVO'),
  referencia: z.string().max(100).optional(),
  observaciones: z.string().max(300).optional(),
  aplicacionesManuales: z
    .array(
      z.object({
        ventaId: z.coerce.number().int().positive(),
        monto: z.coerce.number().positive(),
      })
    )
    .optional(),
});

const pagoTerceroSchema = z.object({
  fechaOperativa: z.string().optional(),
  terceroId: z.coerce.number().int().positive(),
  montoPagado: z.coerce.number().min(0),
  descuentoProntoPago: z.coerce.number().min(0).default(0),
  medioPago: z.enum(['EFECTIVO', 'TRANSFERENCIA']).default('EFECTIVO'),
  referencia: z.string().max(100).optional(),
  observaciones: z.string().max(300).optional(),
  aplicacionesManuales: z
    .array(
      z.object({
        obligacionCompraId: z.coerce.number().int().positive(),
        monto: z.coerce.number().positive(),
      })
    )
    .optional(),
});

const movimientoManualSchema = z.object({
  fechaOperativa: z.string().optional(),
  tipo: z.enum(['INGRESO', 'EGRESO']),
  medioPago: z.enum(['EFECTIVO', 'TRANSFERENCIA']).default('EFECTIVO'),
  categoria: z.enum(['GASTO_OPERATIVO', 'OTRO_INGRESO']),
  subcategoria: z.string().max(80).optional(),
  terceroId: z.coerce.number().int().positive().nullable().optional(),
  monto: z.coerce.number().positive(),
  descripcion: z.string().min(2).max(200),
  referencia: z.string().max(100).optional(),
});

const loteTesoreriaSchema = z.object({
  fechaOperativa: z.string().optional(),
  abonosClientes: z.array(abonoClienteSchema.omit({ fechaOperativa: true })).default([]),
  pagosTerceros: z.array(pagoTerceroSchema.omit({ fechaOperativa: true })).default([]),
  movimientosManuales: z.array(movimientoManualSchema.omit({ fechaOperativa: true })).default([]),
});

export async function ejecutarAbonoClienteTx(
  tx: Prisma.TransactionClient,
  input: z.infer<typeof abonoClienteSchema>,
  fechaOperativa: Date,
  usuarioId: number,
  ipOrigen: string
) {
  const recibido = roundMoney(input.montoRecibido);
  const descuento = roundMoney(input.descuentoProntoPago);
  const totalAplicar = roundMoney(recibido.plus(descuento));

  if (totalAplicar.lte(0)) {
    throw new AppError('El monto recibido más descuento debe ser mayor a cero', 400, 'INVALID_AMOUNT');
  }

  const cliente = await tx.tercero.findUniqueOrThrow({ where: { id: input.terceroClienteId } });

  const facturas =
    input.aplicacionesManuales && input.aplicacionesManuales.length > 0
      ? await tx.venta.findMany({
          where: {
            id: { in: input.aplicacionesManuales.map((a) => a.ventaId) },
            terceroClienteId: cliente.id,
            estado: 'ACTIVO',
            saldoPendiente: { gt: 0 },
          },
        })
      : await tx.venta.findMany({
          where: { terceroClienteId: cliente.id, estado: 'ACTIVO', saldoPendiente: { gt: 0 } },
          orderBy: [{ fechaOperativa: 'asc' }, { id: 'asc' }],
        });

  const manualMap = new Map(
    (input.aplicacionesManuales ?? []).map((a) => [a.ventaId, roundMoney(a.monto)])
  );

  // Validación estricta anti-sobrepago para conservar cuadre exacto PYG
  let capacidadTotal = D(0);
  for (const f of facturas) {
    const s = D(f.saldoPendiente);
    const tope = manualMap.size > 0 ? manualMap.get(f.id) ?? D(0) : s;
    if (manualMap.size > 0 && tope.gt(s)) {
      throw new AppError(
        `El monto manual ($${tope.toFixed(2)}) supera el saldo pendiente de la factura ${f.consecutivo} ($${s.toFixed(2)}).`,
        400,
        'PAYMENT_EXCEEDS_INVOICE'
      );
    }
    capacidadTotal = roundMoney(capacidadTotal.plus(s.lt(tope) ? s : tope));
  }

  if (capacidadTotal.lte(0)) {
    throw new AppError(
      `El cliente ${cliente.nombre} no tiene facturas pendientes para aplicar el abono.`,
      400,
      'NO_PENDING_INVOICES'
    );
  }
  if (totalAplicar.gt(capacidadTotal)) {
    throw new AppError(
      `El abono total ($${totalAplicar.toFixed(2)}) supera el saldo pendiente disponible de ${cliente.nombre} ($${capacidadTotal.toFixed(2)}).`,
      400,
      'PAYMENT_EXCEEDS_BALANCE'
    );
  }

  const consecutivo = await generarConsecutivo(tx, 'RC');
  const abono = await tx.abonoCliente.create({
    data: {
      consecutivo,
      fechaOperativa,
      terceroClienteId: cliente.id,
      montoRecibido: recibido.toFixed(2),
      descuentoProntoPago: descuento.toFixed(2),
      medioPago: input.medioPago,
      referencia: input.referencia,
      observaciones: input.observaciones,
      usuarioId,
    },
  });

  let restanteEfectivo = recibido;
  let restanteDesc = descuento;

  for (const f of facturas) {
    if (restanteEfectivo.plus(restanteDesc).lte(0)) break;
    const saldoFactura = D(f.saldoPendiente);
    const topeFactura = manualMap.size > 0 ? manualMap.get(f.id) ?? D(0) : saldoFactura;
    const porCubrir = saldoFactura.lt(topeFactura) ? saldoFactura : topeFactura;
    if (porCubrir.lte(0)) continue;

    const appEf = restanteEfectivo.gte(porCubrir) ? porCubrir : restanteEfectivo;
    restanteEfectivo = roundMoney(restanteEfectivo.minus(appEf));

    const faltanteLinea = roundMoney(porCubrir.minus(appEf));
    const appDesc = restanteDesc.gte(faltanteLinea) ? faltanteLinea : restanteDesc;
    restanteDesc = roundMoney(restanteDesc.minus(appDesc));

    const totalLinea = roundMoney(appEf.plus(appDesc));
    if (totalLinea.lte(0)) continue;

    await tx.aplicacionAbonoCliente.create({
      data: {
        abonoClienteId: abono.id,
        ventaId: f.id,
        montoAplicado: appEf.toFixed(2),
        descuentoAplicado: appDesc.toFixed(2),
      },
    });

    await tx.venta.update({
      where: { id: f.id },
      data: { saldoPendiente: roundMoney(saldoFactura.minus(totalLinea)).toFixed(2) },
    });
  }

  await tx.tercero.update({
    where: { id: cliente.id },
    data: { saldoPorCobrar: roundMoney(D(cliente.saldoPorCobrar).minus(totalAplicar)).toFixed(2) },
  });

  if (recibido.gt(0)) {
    await registrarMovimientoCaja(tx, {
      fechaOperativa,
      tipo: 'INGRESO',
      medioPago: input.medioPago,
      categoria: 'ABONO_CARTERA',
      terceroId: cliente.id,
      monto: recibido.toFixed(2),
      descripcion: `Recibo ${consecutivo} - ${cliente.nombre}`,
      referencia: input.referencia,
      entidadOrigen: 'AbonoCliente',
      entidadOrigenId: abono.id,
      usuarioId,
    });
  }

  await registrarAuditoria(tx, {
    usuarioId,
    entidad: 'AbonoCliente',
    entidadId: abono.id,
    accion: 'CREAR',
    valorNuevo: { consecutivo, recibido: recibido.toFixed(2), descuento: descuento.toFixed(2) },
    ipOrigen,
  });

  return abono;
}

export async function ejecutarPagoTerceroTx(
  tx: Prisma.TransactionClient,
  input: z.infer<typeof pagoTerceroSchema>,
  fechaOperativa: Date,
  usuarioId: number,
  ipOrigen: string
) {
  const pagado = roundMoney(input.montoPagado);
  const descuento = roundMoney(input.descuentoProntoPago);
  const totalAplicar = roundMoney(pagado.plus(descuento));

  if (totalAplicar.lte(0)) {
    throw new AppError('El monto pagado más descuento debe ser mayor a cero', 400, 'INVALID_AMOUNT');
  }

  const tercero = await tx.tercero.findUniqueOrThrow({ where: { id: input.terceroId } });

  const obligaciones =
    input.aplicacionesManuales && input.aplicacionesManuales.length > 0
      ? await tx.obligacionCompra.findMany({
          where: {
            id: { in: input.aplicacionesManuales.map((a) => a.obligacionCompraId) },
            terceroId: tercero.id,
            estado: 'ACTIVO',
            saldoPendiente: { gt: 0 },
          },
        })
      : await tx.obligacionCompra.findMany({
          where: { terceroId: tercero.id, estado: 'ACTIVO', saldoPendiente: { gt: 0 } },
          orderBy: [{ fechaOperativa: 'asc' }, { id: 'asc' }],
        });

  const manualMap = new Map(
    (input.aplicacionesManuales ?? []).map((a) => [a.obligacionCompraId, roundMoney(a.monto)])
  );

  let capacidadTotal = D(0);
  for (const ob of obligaciones) {
    const s = D(ob.saldoPendiente);
    const tope = manualMap.size > 0 ? manualMap.get(ob.id) ?? D(0) : s;
    if (manualMap.size > 0 && tope.gt(s)) {
      throw new AppError(
        `El monto manual ($${tope.toFixed(2)}) supera el saldo pendiente de la obligación ${ob.consecutivo} ($${s.toFixed(2)}).`,
        400,
        'PAYMENT_EXCEEDS_PAYABLE'
      );
    }
    capacidadTotal = roundMoney(capacidadTotal.plus(s.lt(tope) ? s : tope));
  }

  if (capacidadTotal.lte(0)) {
    throw new AppError(
      `El tercero ${tercero.nombre} no tiene obligaciones pendientes por pagar.`,
      400,
      'NO_PENDING_PAYABLES'
    );
  }
  if (totalAplicar.gt(capacidadTotal)) {
    throw new AppError(
      `El pago total ($${totalAplicar.toFixed(2)}) supera el saldo pendiente por pagar a ${tercero.nombre} ($${capacidadTotal.toFixed(2)}).`,
      400,
      'PAYMENT_EXCEEDS_BALANCE'
    );
  }

  const consecutivo = await generarConsecutivo(tx, 'CE');
  const pago = await tx.pagoTercero.create({
    data: {
      consecutivo,
      fechaOperativa,
      terceroId: tercero.id,
      montoPagado: pagado.toFixed(2),
      descuentoProntoPago: descuento.toFixed(2),
      medioPago: input.medioPago,
      referencia: input.referencia,
      observaciones: input.observaciones,
      usuarioId,
    },
  });

  let restanteEf = pagado;
  let restanteDesc = descuento;

  for (const ob of obligaciones) {
    if (restanteEf.plus(restanteDesc).lte(0)) break;
    const saldoOb = D(ob.saldoPendiente);
    const topeOb = manualMap.size > 0 ? manualMap.get(ob.id) ?? D(0) : saldoOb;
    const porCubrir = saldoOb.lt(topeOb) ? saldoOb : topeOb;
    if (porCubrir.lte(0)) continue;

    const appEf = restanteEf.gte(porCubrir) ? porCubrir : restanteEf;
    restanteEf = roundMoney(restanteEf.minus(appEf));

    const faltanteLinea = roundMoney(porCubrir.minus(appEf));
    const appDesc = restanteDesc.gte(faltanteLinea) ? faltanteLinea : restanteDesc;
    restanteDesc = roundMoney(restanteDesc.minus(appDesc));

    const totalLinea = roundMoney(appEf.plus(appDesc));
    if (totalLinea.lte(0)) continue;

    await tx.aplicacionPagoTercero.create({
      data: {
        pagoTerceroId: pago.id,
        obligacionCompraId: ob.id,
        montoAplicado: appEf.toFixed(2),
        descuentoAplicado: appDesc.toFixed(2),
      },
    });

    await tx.obligacionCompra.update({
      where: { id: ob.id },
      data: { saldoPendiente: roundMoney(saldoOb.minus(totalLinea)).toFixed(2) },
    });
  }

  await tx.tercero.update({
    where: { id: tercero.id },
    data: { saldoPorPagar: roundMoney(D(tercero.saldoPorPagar).minus(totalAplicar)).toFixed(2) },
  });

  if (pagado.gt(0)) {
    await registrarMovimientoCaja(tx, {
      fechaOperativa,
      tipo: 'EGRESO',
      medioPago: input.medioPago,
      categoria: 'PAGO_TERCERO',
      terceroId: tercero.id,
      monto: pagado.toFixed(2),
      descripcion: `Egreso ${consecutivo} - ${tercero.nombre}`,
      referencia: input.referencia,
      entidadOrigen: 'PagoTercero',
      entidadOrigenId: pago.id,
      usuarioId,
    });
  }

  await registrarAuditoria(tx, {
    usuarioId,
    entidad: 'PagoTercero',
    entidadId: pago.id,
    accion: 'CREAR',
    valorNuevo: { consecutivo, pagado: pagado.toFixed(2), descuento: descuento.toFixed(2) },
    ipOrigen,
  });

  return pago;
}

export async function tesoreriaRoutes(app: FastifyInstance) {
  app.addHook('onRequest', authenticate);

  app.get('/abonos-clientes', async () => {
    const items = await prisma.abonoCliente.findMany({
      include: {
        terceroCliente: { select: { id: true, codigo: true, nombre: true } },
        aplicaciones: { include: { venta: { select: { consecutivo: true } } } },
      },
      orderBy: { id: 'desc' },
      take: 150,
    });
    return { items };
  });

  app.get('/pagos-terceros', async () => {
    const items = await prisma.pagoTercero.findMany({
      include: {
        tercero: { select: { id: true, codigo: true, nombre: true } },
        aplicaciones: { include: { obligacionCompra: { select: { consecutivo: true, origen: true } } } },
      },
      orderBy: { id: 'desc' },
      take: 150,
    });
    return { items };
  });

  app.get('/movimientos-manuales', async () => {
    const items = await prisma.movimientoCaja.findMany({
      where: { categoria: { in: ['GASTO_OPERATIVO', 'OTRO_INGRESO'] } },
      include: { tercero: { select: { id: true, codigo: true, nombre: true } } },
      orderBy: { id: 'desc' },
      take: 150,
    });
    return { items };
  });

  app.post('/abonos-clientes', async (request, reply) => {
    const body = abonoClienteSchema.parse(request.body);
    const fechaOperativa = parseFechaOperativa(body.fechaOperativa);
    const item = await prisma.$transaction((tx) =>
      ejecutarAbonoClienteTx(tx, body, fechaOperativa, request.user.id, request.ip)
    );
    return reply.status(201).send({ item });
  });

  app.post('/abonos-clientes/:id/anular', async (request) => {
    const { id } = request.params as { id: string };
    const body = z
      .object({
        motivo: z.string().min(3),
        modoCajaCerrada: z.enum(['BLOQUEAR', 'REABRIR_FECHA', 'REVERSION_ACTUAL']).default('BLOQUEAR'),
        fechaReversion: z.string().optional(),
      })
      .parse(request.body);

    const anulado = await prisma.$transaction(async (tx) => {
      const abono = await tx.abonoCliente.findUniqueOrThrow({
        where: { id: Number(id) },
        include: { aplicaciones: { include: { venta: true } } },
      });
      if (abono.estado === 'ANULADO') {
        throw new AppError('El abono ya está anulado', 400, 'ALREADY_ANNULLED');
      }

      await revertirMovimientosCajaDeDocumento(tx, {
        entidadOrigen: 'AbonoCliente',
        entidadOrigenId: abono.id,
        fechaDocumento: abono.fechaOperativa,
        modoCajaCerrada: body.modoCajaCerrada,
        fechaReversion: body.fechaReversion ? parseFechaOperativa(body.fechaReversion) : undefined,
        motivo: body.motivo,
        usuarioId: request.user.id,
        ipOrigen: request.ip,
      });

      let totalRevertido = D(0);
      for (const appDet of abono.aplicaciones) {
        const tot = roundMoney(D(appDet.montoAplicado).plus(appDet.descuentoAplicado));
        await tx.venta.update({
          where: { id: appDet.ventaId },
          data: { saldoPendiente: roundMoney(D(appDet.venta.saldoPendiente).plus(tot)).toFixed(2) },
        });
        totalRevertido = roundMoney(totalRevertido.plus(tot));
      }

      const cli = await tx.tercero.findUniqueOrThrow({ where: { id: abono.terceroClienteId } });
      await tx.tercero.update({
        where: { id: cli.id },
        data: { saldoPorCobrar: roundMoney(D(cli.saldoPorCobrar).plus(totalRevertido)).toFixed(2) },
      });

      const upd = await tx.abonoCliente.update({
        where: { id: abono.id },
        data: { estado: 'ANULADO', motivoAnulacion: body.motivo },
      });

      await registrarAuditoria(tx, {
        usuarioId: request.user.id,
        entidad: 'AbonoCliente',
        entidadId: abono.id,
        accion: 'ANULAR',
        motivo: body.motivo,
        ipOrigen: request.ip,
      });

      return upd;
    });

    return { item: anulado };
  });

  app.post('/pagos-terceros', async (request, reply) => {
    const body = pagoTerceroSchema.parse(request.body);
    const fechaOperativa = parseFechaOperativa(body.fechaOperativa);
    const item = await prisma.$transaction((tx) =>
      ejecutarPagoTerceroTx(tx, body, fechaOperativa, request.user.id, request.ip)
    );
    return reply.status(201).send({ item });
  });

  app.post('/pagos-terceros/:id/anular', async (request) => {
    const { id } = request.params as { id: string };
    const body = z
      .object({
        motivo: z.string().min(3),
        modoCajaCerrada: z.enum(['BLOQUEAR', 'REABRIR_FECHA', 'REVERSION_ACTUAL']).default('BLOQUEAR'),
        fechaReversion: z.string().optional(),
      })
      .parse(request.body);

    const anulado = await prisma.$transaction(async (tx) => {
      const pago = await tx.pagoTercero.findUniqueOrThrow({
        where: { id: Number(id) },
        include: { aplicaciones: { include: { obligacionCompra: true } } },
      });
      if (pago.estado === 'ANULADO') {
        throw new AppError('El pago ya está anulado', 400, 'ALREADY_ANNULLED');
      }

      await revertirMovimientosCajaDeDocumento(tx, {
        entidadOrigen: 'PagoTercero',
        entidadOrigenId: pago.id,
        fechaDocumento: pago.fechaOperativa,
        modoCajaCerrada: body.modoCajaCerrada,
        fechaReversion: body.fechaReversion ? parseFechaOperativa(body.fechaReversion) : undefined,
        motivo: body.motivo,
        usuarioId: request.user.id,
        ipOrigen: request.ip,
      });

      let totalRevertido = D(0);
      for (const appDet of pago.aplicaciones) {
        const tot = roundMoney(D(appDet.montoAplicado).plus(appDet.descuentoAplicado));
        await tx.obligacionCompra.update({
          where: { id: appDet.obligacionCompraId },
          data: { saldoPendiente: roundMoney(D(appDet.obligacionCompra.saldoPendiente).plus(tot)).toFixed(2) },
        });
        totalRevertido = roundMoney(totalRevertido.plus(tot));
      }

      const ter = await tx.tercero.findUniqueOrThrow({ where: { id: pago.terceroId } });
      await tx.tercero.update({
        where: { id: ter.id },
        data: { saldoPorPagar: roundMoney(D(ter.saldoPorPagar).plus(totalRevertido)).toFixed(2) },
      });

      const upd = await tx.pagoTercero.update({
        where: { id: pago.id },
        data: { estado: 'ANULADO', motivoAnulacion: body.motivo },
      });

      await registrarAuditoria(tx, {
        usuarioId: request.user.id,
        entidad: 'PagoTercero',
        entidadId: pago.id,
        accion: 'ANULAR',
        motivo: body.motivo,
        ipOrigen: request.ip,
      });

      return upd;
    });

    return { item: anulado };
  });

  app.post('/movimientos-manuales', async (request, reply) => {
    const body = movimientoManualSchema.parse(request.body);
    const fechaOperativa = parseFechaOperativa(body.fechaOperativa);

    const item = await prisma.$transaction(async (tx) => {
      const mov = await registrarMovimientoCaja(tx, {
        fechaOperativa,
        tipo: body.tipo,
        medioPago: body.medioPago,
        categoria: body.categoria,
        subcategoria: body.subcategoria,
        terceroId: body.terceroId ?? null,
        monto: body.monto,
        descripcion: body.descripcion,
        referencia: body.referencia,
        entidadOrigen: 'MovimientoManual',
        usuarioId: request.user.id,
      });

      if (mov) {
        await tx.movimientoCaja.update({
          where: { id: mov.id },
          data: { entidadOrigenId: mov.id },
        });
      }

      await registrarAuditoria(tx, {
        usuarioId: request.user.id,
        entidad: 'MovimientoCaja',
        entidadId: mov?.id ?? 0,
        accion: 'CREAR_MANUAL',
        valorNuevo: body,
        ipOrigen: request.ip,
      });
      return mov;
    });

    return reply.status(201).send({ item });
  });

  app.post('/movimientos-manuales/:id/anular', async (request) => {
    const { id } = request.params as { id: string };
    const body = z
      .object({
        motivo: z.string().min(3),
        modoCajaCerrada: z.enum(['BLOQUEAR', 'REABRIR_FECHA', 'REVERSION_ACTUAL']).default('BLOQUEAR'),
        fechaReversion: z.string().optional(),
      })
      .parse(request.body);

    const anulado = await prisma.$transaction(async (tx) => {
      const mov = await tx.movimientoCaja.findUniqueOrThrow({ where: { id: Number(id) } });
      if (mov.estado === 'ANULADO') {
        throw new AppError('El movimiento ya está anulado', 400, 'ALREADY_ANNULLED');
      }
      if (mov.categoria !== 'GASTO_OPERATIVO' && mov.categoria !== 'OTRO_INGRESO') {
        throw new AppError('Solo se pueden anular movimientos manuales desde este endpoint', 400);
      }

      await tx.movimientoCaja.update({
        where: { id: mov.id },
        data: { entidadOrigen: 'MovimientoManual', entidadOrigenId: mov.id },
      });

      await revertirMovimientosCajaDeDocumento(tx, {
        entidadOrigen: 'MovimientoManual',
        entidadOrigenId: mov.id,
        fechaDocumento: mov.fechaOperativa,
        modoCajaCerrada: body.modoCajaCerrada,
        fechaReversion: body.fechaReversion ? parseFechaOperativa(body.fechaReversion) : undefined,
        motivo: body.motivo,
        usuarioId: request.user.id,
        ipOrigen: request.ip,
      });

      await registrarAuditoria(tx, {
        usuarioId: request.user.id,
        entidad: 'MovimientoCaja',
        entidadId: mov.id,
        accion: 'ANULAR_MANUAL',
        motivo: body.motivo,
        ipOrigen: request.ip,
      });

      return tx.movimientoCaja.findUniqueOrThrow({ where: { id: mov.id } });
    });

    return { item: anulado };
  });

  app.post('/lote', async (request, reply) => {
    const body = loteTesoreriaSchema.parse(request.body);
    const fechaOperativa = parseFechaOperativa(body.fechaOperativa);

    const res = await prisma.$transaction(async (tx) => {
      const abonos = [];
      for (const a of body.abonosClientes) {
        abonos.push(await ejecutarAbonoClienteTx(tx, a, fechaOperativa, request.user.id, request.ip));
      }

      const pagos = [];
      for (const p of body.pagosTerceros) {
        pagos.push(await ejecutarPagoTerceroTx(tx, p, fechaOperativa, request.user.id, request.ip));
      }

      const manuales = [];
      for (const m of body.movimientosManuales) {
        const mov = await registrarMovimientoCaja(tx, {
          fechaOperativa,
          tipo: m.tipo,
          medioPago: m.medioPago,
          categoria: m.categoria,
          subcategoria: m.subcategoria,
          terceroId: m.terceroId ?? null,
          monto: m.monto,
          descripcion: m.descripcion,
          referencia: m.referencia,
          entidadOrigen: 'MovimientoManual',
          usuarioId: request.user.id,
        });
        if (mov) {
          await tx.movimientoCaja.update({ where: { id: mov.id }, data: { entidadOrigenId: mov.id } });
        }
        manuales.push(mov);
      }

      return { abonos, pagos, manuales };
    });

    return reply.status(201).send(res);
  });
}

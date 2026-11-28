import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { prisma } from '../../config/prisma.js';
import { authenticate } from '../../plugins/auth.js';
import { AppError } from '../../plugins/errorHandler.js';
import { D, roundBultos, roundMoney, roundUnitPrice } from '../../utils/decimal.js';
import { addDays, parseFechaOperativa } from '../../utils/fecha.js';
import { generarConsecutivo } from '../../utils/consecutivo.js';
import { registrarAuditoria } from '../auditoria/auditoria.service.js';
import { aplicarMovimientoInventario, bloquearProductosOrdenados } from '../../services/kardex.service.js';
import { registrarMovimientoCaja, revertirMovimientosCajaDeDocumento } from '../../services/caja.service.js';

const createViajeSchema = z.object({
  fechaOperativa: z.string().optional(),
  variedadId: z.coerce.number().int().positive(),
  proveedorId: z.coerce.number().int().positive(),
  modalidadPapa: z.enum(['CONTADO', 'CREDITO']),
  medioPagoPapa: z.enum(['EFECTIVO', 'TRANSFERENCIA']).optional(),
  diasPlazoPapa: z.coerce.number().int().min(0).default(15),
  bultosTramo1: z.coerce.number().positive(),
  precioTramo1: z.coerce.number().min(0),
  bultosTramo2: z.coerce.number().min(0).default(0),
  precioTramo2: z.coerce.number().min(0).default(0),

  // Lavadero 1
  lavadero1Id: z.coerce.number().int().positive().nullable().optional(),
  modalidadLav1: z.enum(['CONTADO', 'CREDITO']).optional(),
  medioPagoLav1: z.enum(['EFECTIVO', 'TRANSFERENCIA']).optional(),
  lav1Bultos50: z.coerce.number().min(0).default(0),
  lav1Tarifa50: z.coerce.number().min(0).default(4500),
  lav1Bultos65: z.coerce.number().min(0).default(0),
  lav1Tarifa65: z.coerce.number().min(0).default(3200),

  // Lavadero 2
  lavadero2Id: z.coerce.number().int().positive().nullable().optional(),
  modalidadLav2: z.enum(['CONTADO', 'CREDITO']).optional(),
  medioPagoLav2: z.enum(['EFECTIVO', 'TRANSFERENCIA']).optional(),
  lav2Bultos50: z.coerce.number().min(0).default(0),
  lav2Tarifa50: z.coerce.number().min(0).default(4500),
  lav2Bultos65: z.coerce.number().min(0).default(0),
  lav2Tarifa65: z.coerce.number().min(0).default(3200),

  // Flete y Descargue
  transportadorId: z.coerce.number().int().positive().nullable().optional(),
  modalidadFlete: z.enum(['CONTADO', 'CREDITO']).optional(),
  medioPagoFlete: z.enum(['EFECTIVO', 'TRANSFERENCIA']).optional(),
  totalFlete: z.coerce.number().min(0).default(0),

  terceroDescargueId: z.coerce.number().int().positive().nullable().optional(),
  modalidadDescargue: z.enum(['CONTADO', 'CREDITO']).optional(),
  medioPagoDescargue: z.enum(['EFECTIVO', 'TRANSFERENCIA']).optional(),
  tarifaDescargue: z.coerce.number().min(0).default(0),

  observaciones: z.string().max(500).optional(),
  detalles: z
    .array(
      z.object({
        productoId: z.coerce.number().int().positive(),
        cantidadBultos: z.coerce.number().positive(),
        marcaAbsorcionX: z.boolean().default(false),
        precioBase: z.coerce.number().min(0).default(0),
      })
    )
    .min(1),
});

export async function viajesRoutes(app: FastifyInstance) {
  app.addHook('onRequest', authenticate);

  app.get('/', async (request) => {
    const q = request.query as { desde?: string; hasta?: string; estado?: string };
    const where: Record<string, unknown> = {};
    if (q.estado) where.estado = q.estado;
    if (q.desde || q.hasta) {
      where.fechaOperativa = {
        ...(q.desde ? { gte: parseFechaOperativa(q.desde) } : {}),
        ...(q.hasta ? { lte: parseFechaOperativa(q.hasta) } : {}),
      };
    }

    const items = await prisma.liquidacionViaje.findMany({
      where,
      include: {
        variedad: true,
        proveedor: { select: { id: true, codigo: true, nombre: true } },
        lavadero1: { select: { id: true, codigo: true, nombre: true } },
        lavadero2: { select: { id: true, codigo: true, nombre: true } },
        transportador: { select: { id: true, codigo: true, nombre: true } },
        terceroDescargue: { select: { id: true, codigo: true, nombre: true } },
        detalles: { include: { producto: { select: { id: true, codigo: true, nombre: true } } } },
        obligaciones: {
          include: { tercero: { select: { id: true, codigo: true, nombre: true } } },
        },
      },
      orderBy: { id: 'desc' },
      take: 150,
    });
    return { items };
  });

  app.get('/:id', async (request) => {
    const { id } = request.params as { id: string };
    const item = await prisma.liquidacionViaje.findUniqueOrThrow({
      where: { id: Number(id) },
      include: {
        variedad: true,
        proveedor: true,
        lavadero1: true,
        lavadero2: true,
        transportador: true,
        terceroDescargue: true,
        detalles: { include: { producto: true } },
        obligaciones: { include: { tercero: true } },
      },
    });
    return { item };
  });

  app.post('/', async (request, reply) => {
    const body = createViajeSchema.parse(request.body);
    const fechaOperativa = parseFechaOperativa(body.fechaOperativa);

    const b1 = roundBultos(body.bultosTramo1);
    const p1 = roundMoney(body.precioTramo1);
    const b2 = roundBultos(body.bultosTramo2);
    const p2 = roundMoney(body.precioTramo2);
    const bultosSucios = roundBultos(b1.plus(b2));
    const totalPapaSucia = roundMoney(b1.mul(p1).plus(b2.mul(p2)));

    const totalLavada1 = body.lavadero1Id
      ? roundMoney(
          D(body.lav1Bultos50)
            .mul(body.lav1Tarifa50)
            .plus(D(body.lav1Bultos65).mul(body.lav1Tarifa65))
        )
      : D(0);

    const totalLavada2 = body.lavadero2Id
      ? roundMoney(
          D(body.lav2Bultos50)
            .mul(body.lav2Tarifa50)
            .plus(D(body.lav2Bultos65).mul(body.lav2Tarifa65))
        )
      : D(0);

    const totalFlete = body.transportadorId ? roundMoney(body.totalFlete) : D(0);

    const totalBultosLimpios = body.detalles.reduce(
      (acc, d) => roundBultos(acc.plus(d.cantidadBultos)),
      D(0)
    );
    const mermaLavadoBultos = roundBultos(bultosSucios.minus(totalBultosLimpios));

    const totalDescargue =
      body.terceroDescargueId && D(body.tarifaDescargue).gt(0)
        ? roundMoney(bultosSucios.mul(body.tarifaDescargue))
        : D(0);

    const granTotalViaje = roundMoney(
      totalPapaSucia.plus(totalLavada1).plus(totalLavada2).plus(totalFlete).plus(totalDescargue)
    );

    // Cuadre matemático estricto con Marca "X"
    let sumaSinX = D(0);
    let bultosConX = D(0);
    const lineasX: number[] = [];

    body.detalles.forEach((d, idx) => {
      if (d.marcaAbsorcionX) {
        bultosConX = roundBultos(bultosConX.plus(d.cantidadBultos));
        lineasX.push(idx);
      } else {
        sumaSinX = roundMoney(sumaSinX.plus(D(d.cantidadBultos).mul(d.precioBase)));
      }
    });

    if (sumaSinX.gt(granTotalViaje)) {
      throw new AppError(
        `Los calibres sin marca "X" ($${sumaSinX.toFixed(2)}) superan el Gran Total del Viaje ($${granTotalViaje.toFixed(2)}).`,
        400,
        'PRESUPUESTO_DESCUADRADO'
      );
    }

    const remanente = roundMoney(granTotalViaje.minus(sumaSinX));
    if (remanente.gt(0) && bultosConX.lte(0)) {
      throw new AppError(
        'Debe marcar al menos un calibre con "X" para absorber el remanente del viaje.',
        400,
        'MARCA_X_REQUERIDA'
      );
    }

    const costoUnitarioX = bultosConX.gt(0) ? roundUnitPrice(remanente.div(bultosConX)) : D(0);
    let acumuladoX = D(0);

    const detallesCalculados = body.detalles.map((d, idx) => {
      const cant = roundBultos(d.cantidadBultos);
      if (d.marcaAbsorcionX) {
        const esUltimaX = idx === lineasX[lineasX.length - 1];
        const subtotal = esUltimaX
          ? roundMoney(remanente.minus(acumuladoX))
          : roundMoney(cant.mul(costoUnitarioX));
        acumuladoX = roundMoney(acumuladoX.plus(subtotal));
        const unitFinal = cant.gt(0) ? roundUnitPrice(subtotal.div(cant)) : D(0);
        return {
          productoId: d.productoId,
          cantidadBultos: cant,
          marcaAbsorcionX: true,
          precioBase: D(0),
          costoUnitarioFinal: unitFinal,
          subtotalAsignado: subtotal,
        };
      } else {
        const pBase = roundMoney(d.precioBase);
        const subtotal = roundMoney(cant.mul(pBase));
        return {
          productoId: d.productoId,
          cantidadBultos: cant,
          marcaAbsorcionX: false,
          precioBase: pBase,
          costoUnitarioFinal: roundUnitPrice(pBase),
          subtotalAsignado: subtotal,
        };
      }
    });

    const viaje = await prisma.$transaction(async (tx) => {
      await bloquearProductosOrdenados(
        tx,
        detallesCalculados.map((d) => d.productoId)
      );

      const consecutivoPp = await generarConsecutivo(tx, 'PP');

      const created = await tx.liquidacionViaje.create({
        data: {
          consecutivo: consecutivoPp,
          fechaOperativa,
          variedadId: body.variedadId,
          proveedorId: body.proveedorId,
          modalidadPapa: body.modalidadPapa,
          bultosSucios: bultosSucios.toFixed(2),
          bultosTramo1: b1.toFixed(2),
          precioTramo1: p1.toFixed(2),
          bultosTramo2: b2.toFixed(2),
          precioTramo2: p2.toFixed(2),
          totalPapaSucia: totalPapaSucia.toFixed(2),
          lavadero1Id: body.lavadero1Id ?? null,
          modalidadLav1: body.lavadero1Id ? body.modalidadLav1 ?? 'CREDITO' : null,
          lav1Bultos50: D(body.lav1Bultos50).toFixed(2),
          lav1Tarifa50: D(body.lav1Tarifa50).toFixed(2),
          lav1Bultos65: D(body.lav1Bultos65).toFixed(2),
          lav1Tarifa65: D(body.lav1Tarifa65).toFixed(2),
          totalLavada1: totalLavada1.toFixed(2),
          lavadero2Id: body.lavadero2Id ?? null,
          modalidadLav2: body.lavadero2Id ? body.modalidadLav2 ?? 'CREDITO' : null,
          lav2Bultos50: D(body.lav2Bultos50).toFixed(2),
          lav2Tarifa50: D(body.lav2Tarifa50).toFixed(2),
          lav2Bultos65: D(body.lav2Bultos65).toFixed(2),
          lav2Tarifa65: D(body.lav2Tarifa65).toFixed(2),
          totalLavada2: totalLavada2.toFixed(2),
          transportadorId: body.transportadorId ?? null,
          modalidadFlete: body.transportadorId ? body.modalidadFlete ?? 'CONTADO' : null,
          totalFlete: totalFlete.toFixed(2),
          terceroDescargueId: body.terceroDescargueId ?? null,
          modalidadDescargue: body.terceroDescargueId ? body.modalidadDescargue ?? 'CONTADO' : null,
          tarifaDescargue: D(body.tarifaDescargue).toFixed(2),
          totalDescargue: totalDescargue.toFixed(2),
          granTotalViaje: granTotalViaje.toFixed(2),
          totalBultosLimpios: totalBultosLimpios.toFixed(2),
          mermaLavadoBultos: mermaLavadoBultos.toFixed(2),
          observaciones: body.observaciones,
          usuarioId: request.user.id,
          detalles: {
            create: detallesCalculados.map((d) => ({
              productoId: d.productoId,
              cantidadBultos: d.cantidadBultos.toFixed(2),
              marcaAbsorcionX: d.marcaAbsorcionX,
              precioBase: d.precioBase.toFixed(2),
              costoUnitarioFinal: d.costoUnitarioFinal.toFixed(4),
              subtotalAsignado: d.subtotalAsignado.toFixed(2),
            })),
          },
        },
        include: { detalles: true },
      });

      const crearObligacionRubro = async (
        terceroId: number | null | undefined,
        monto: typeof totalPapaSucia,
        origen: 'VIAJE_PAPA' | 'VIAJE_LAVADA' | 'VIAJE_FLETE' | 'VIAJE_DESCARGUE',
        modalidad: 'CONTADO' | 'CREDITO',
        medioPago: 'EFECTIVO' | 'TRANSFERENCIA' | undefined,
        descripcion: string
      ) => {
        if (!terceroId || monto.lte(0)) return;
        const consecutivoCp = await generarConsecutivo(tx, 'CP');
        const saldo = modalidad === 'CREDITO' ? monto : D(0);

        const ob = await tx.obligacionCompra.create({
          data: {
            consecutivo: consecutivoCp,
            fechaOperativa,
            terceroId,
            origen,
            liquidacionViajeId: created.id,
            modalidad,
            fechaVencimiento: modalidad === 'CREDITO' ? addDays(fechaOperativa, body.diasPlazoPapa) : null,
            total: monto.toFixed(2),
            saldoPendiente: saldo.toFixed(2),
            observaciones: `${descripcion} (${consecutivoPp})`,
            usuarioId: request.user.id,
          },
        });

        if (modalidad === 'CREDITO') {
          const ter = await tx.tercero.findUniqueOrThrow({ where: { id: terceroId } });
          await tx.tercero.update({
            where: { id: terceroId },
            data: { saldoPorPagar: roundMoney(D(ter.saldoPorPagar).plus(monto)).toFixed(2) },
          });
        } else {
          await registrarMovimientoCaja(tx, {
            fechaOperativa,
            tipo: 'EGRESO',
            medioPago: medioPago ?? 'EFECTIVO',
            categoria: 'COMPRA_CONTADO',
            terceroId,
            monto: monto.toFixed(2),
            descripcion: `${descripcion} ${consecutivoPp}`,
            entidadOrigen: 'ObligacionCompra',
            entidadOrigenId: ob.id,
            usuarioId: request.user.id,
          });
        }
      };

      await crearObligacionRubro(
        body.proveedorId,
        totalPapaSucia,
        'VIAJE_PAPA',
        body.modalidadPapa,
        body.medioPagoPapa,
        'Compra papa sucia viaje'
      );
      await crearObligacionRubro(
        body.lavadero1Id,
        totalLavada1,
        'VIAJE_LAVADA',
        body.modalidadLav1 ?? 'CREDITO',
        body.medioPagoLav1,
        'Servicio Lavado 1 viaje'
      );
      await crearObligacionRubro(
        body.lavadero2Id,
        totalLavada2,
        'VIAJE_LAVADA',
        body.modalidadLav2 ?? 'CREDITO',
        body.medioPagoLav2,
        'Servicio Lavado 2 viaje'
      );
      await crearObligacionRubro(
        body.transportadorId,
        totalFlete,
        'VIAJE_FLETE',
        body.modalidadFlete ?? 'CONTADO',
        body.medioPagoFlete,
        'Flete viaje'
      );
      await crearObligacionRubro(
        body.terceroDescargueId,
        totalDescargue,
        'VIAJE_DESCARGUE',
        body.modalidadDescargue ?? 'CONTADO',
        body.medioPagoDescargue,
        'Descargue viaje'
      );

      for (const det of detallesCalculados) {
        await aplicarMovimientoInventario(tx, {
          fechaOperativa,
          productoId: det.productoId,
          tipo: 'ENTRADA_VIAJE',
          deltaBultos: det.cantidadBultos.toFixed(2),
          nuevoValorUnitario: roundMoney(det.costoUnitarioFinal).toFixed(2),
          entidadOrigen: 'LiquidacionViaje',
          entidadOrigenId: created.id,
          consecutivoRef: consecutivoPp,
          usuarioId: request.user.id,
        });
      }

      await registrarAuditoria(tx, {
        usuarioId: request.user.id,
        entidad: 'LiquidacionViaje',
        entidadId: created.id,
        accion: 'CREAR',
        valorNuevo: { consecutivo: consecutivoPp, granTotalViaje: granTotalViaje.toFixed(2) },
        ipOrigen: request.ip,
      });

      return tx.liquidacionViaje.findUniqueOrThrow({
        where: { id: created.id },
        include: { detalles: true, obligaciones: true },
      });
    });

    return reply.status(201).send({ item: viaje });
  });

  app.post('/:id/anular', async (request) => {
    const { id } = request.params as { id: string };
    const viajeId = Number(id);
    const body = z
      .object({
        motivo: z.string().min(3),
        modoCajaCerrada: z.enum(['BLOQUEAR', 'REABRIR_FECHA', 'REVERSION_ACTUAL']).default('BLOQUEAR'),
        fechaReversion: z.string().optional(),
      })
      .parse(request.body);

    const anulado = await prisma.$transaction(async (tx) => {
      const viaje = await tx.liquidacionViaje.findUniqueOrThrow({
        where: { id: viajeId },
        include: {
          detalles: true,
          obligaciones: {
            include: { aplicacionesPago: { include: { pagoTercero: true } } },
          },
        },
      });

      if (viaje.estado === 'ANULADO') {
        throw new AppError('El viaje ya se encuentra anulado', 400, 'ALREADY_ANNULLED');
      }

      for (const ob of viaje.obligaciones) {
        const tienePagosActivos = ob.aplicacionesPago.some((a) => a.pagoTercero.estado === 'ACTIVO');
        const tieneAbonoOCruce =
          ob.modalidad === 'CREDITO' && !D(ob.saldoPendiente).eq(D(ob.total));
        if (tienePagosActivos || tieneAbonoOCruce) {
          throw new AppError(
            `No se puede anular el viaje porque la obligación ${ob.consecutivo} tiene pagos o cruces activos aplicados.`,
            409,
            'HAS_ACTIVE_PAYMENTS'
          );
        }
      }

      await bloquearProductosOrdenados(
        tx,
        viaje.detalles.map((d) => d.productoId)
      );

      let fechaKardex = viaje.fechaOperativa;
      for (const ob of viaje.obligaciones) {
        if (ob.modalidad === 'CONTADO') {
          const rev = await revertirMovimientosCajaDeDocumento(tx, {
            entidadOrigen: 'ObligacionCompra',
            entidadOrigenId: ob.id,
            fechaDocumento: ob.fechaOperativa,
            modoCajaCerrada: body.modoCajaCerrada,
            fechaReversion: body.fechaReversion ? parseFechaOperativa(body.fechaReversion) : undefined,
            motivo: body.motivo,
            usuarioId: request.user.id,
            ipOrigen: request.ip,
          });
          fechaKardex = rev.fechaEfectivaKardex;
        }
      }

      for (const det of viaje.detalles) {
        await aplicarMovimientoInventario(tx, {
          fechaOperativa: fechaKardex,
          productoId: det.productoId,
          tipo: 'ANULACION',
          deltaBultos: D(det.cantidadBultos).neg().toFixed(2),
          entidadOrigen: 'LiquidacionViaje',
          entidadOrigenId: viaje.id,
          consecutivoRef: viaje.consecutivo,
          usuarioId: request.user.id,
        });
      }

      for (const ob of viaje.obligaciones) {
        await tx.obligacionCompra.update({
          where: { id: ob.id },
          data: { estado: 'ANULADO', motivoAnulacion: body.motivo, saldoPendiente: '0.00' },
        });
        if (ob.modalidad === 'CREDITO') {
          const ter = await tx.tercero.findUniqueOrThrow({ where: { id: ob.terceroId } });
          await tx.tercero.update({
            where: { id: ob.terceroId },
            data: { saldoPorPagar: roundMoney(D(ter.saldoPorPagar).minus(ob.saldoPendiente)).toFixed(2) },
          });
        }
      }

      const res = await tx.liquidacionViaje.update({
        where: { id: viaje.id },
        data: { estado: 'ANULADO', motivoAnulacion: body.motivo },
      });

      await registrarAuditoria(tx, {
        usuarioId: request.user.id,
        entidad: 'LiquidacionViaje',
        entidadId: viaje.id,
        accion: 'ANULAR',
        motivo: body.motivo,
        ipOrigen: request.ip,
      });

      return res;
    });

    return { item: anulado };
  });
}

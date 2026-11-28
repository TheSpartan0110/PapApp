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

const compraDirectaSchema = z.object({
  fechaOperativa: z.string().optional(),
  terceroId: z.coerce.number().int().positive(),
  modalidad: z.enum(['CONTADO', 'CREDITO']),
  medioPago: z.enum(['EFECTIVO', 'TRANSFERENCIA']).optional(),
  diasPlazo: z.coerce.number().int().min(0).default(15),
  observaciones: z.string().max(500).optional(),

  // Flete y descargue opcionales en compra directa (spec 8.2)
  transportadorId: z.coerce.number().int().positive().nullable().optional(),
  modalidadFlete: z.enum(['CONTADO', 'CREDITO']).optional(),
  medioPagoFlete: z.enum(['EFECTIVO', 'TRANSFERENCIA']).optional(),
  totalFlete: z.coerce.number().min(0).default(0),

  terceroDescargueId: z.coerce.number().int().positive().nullable().optional(),
  modalidadDescargue: z.enum(['CONTADO', 'CREDITO']).optional(),
  medioPagoDescargue: z.enum(['EFECTIVO', 'TRANSFERENCIA']).optional(),
  totalDescargue: z.coerce.number().min(0).default(0),

  detalles: z
    .array(
      z.object({
        productoId: z.coerce.number().int().positive(),
        cantidadBultos: z.coerce.number().positive(),
        modoPrecio: z.enum(['UNITARIO', 'TOTAL']).default('UNITARIO'),
        valor: z.coerce.number().min(0),
        descuento: z.coerce.number().min(0).default(0),
      })
    )
    .min(1),
});

export async function comprasRoutes(app: FastifyInstance) {
  app.addHook('onRequest', authenticate);

  app.get('/obligaciones', async (request) => {
    const q = request.query as { terceroId?: string; soloPendientes?: string; estado?: string; origen?: string };
    const where: Record<string, unknown> = {};
    if (q.terceroId) where.terceroId = Number(q.terceroId);
    if (q.estado) where.estado = q.estado;
    if (q.origen) where.origen = q.origen;
    if (q.soloPendientes === 'true') {
      where.estado = 'ACTIVO';
      where.saldoPendiente = { gt: 0 };
    }

    const items = await prisma.obligacionCompra.findMany({
      where,
      include: {
        tercero: { select: { id: true, codigo: true, nombre: true } },
        detallesDirectos: { include: { producto: { select: { id: true, codigo: true, nombre: true } } } },
      },
      orderBy: { id: 'desc' },
      take: 250,
    });
    return { items };
  });

  app.post('/directas', async (request, reply) => {
    const body = compraDirectaSchema.parse(request.body);
    const fechaOperativa = parseFechaOperativa(body.fechaOperativa);

    let totalCompra = D(0);
    let totalBultos = D(0);
    const lineas = body.detalles.map((d) => {
      const bultos = roundBultos(d.cantidadBultos);
      const descuento = roundMoney(d.descuento);
      let subtotalBruto: typeof totalCompra;
      let precioUnitRef: typeof totalCompra;

      if (d.modoPrecio === 'TOTAL') {
        subtotalBruto = roundMoney(d.valor);
        precioUnitRef = roundUnitPrice(subtotalBruto.div(bultos));
      } else {
        precioUnitRef = roundUnitPrice(d.valor);
        subtotalBruto = roundMoney(bultos.mul(precioUnitRef));
      }
      const subtotalNeto = roundMoney(subtotalBruto.minus(descuento));
      if (subtotalNeto.lt(0)) {
        throw new AppError('El descuento de línea no puede superar el subtotal', 400, 'INVALID_DISCOUNT');
      }
      totalCompra = roundMoney(totalCompra.plus(subtotalNeto));
      totalBultos = roundBultos(totalBultos.plus(bultos));
      return {
        productoId: d.productoId,
        cantidadBultos: bultos,
        modoPrecio: d.modoPrecio,
        precioUnitarioRef: precioUnitRef,
        descuento,
        subtotal: subtotalNeto,
      };
    });

    const fleteMonto = body.transportadorId ? roundMoney(body.totalFlete) : D(0);
    const descMonto = body.terceroDescargueId ? roundMoney(body.totalDescargue) : D(0);
    const adicionalPorBulto = totalBultos.gt(0)
      ? roundMoney(fleteMonto.plus(descMonto).div(totalBultos))
      : D(0);

    const created = await prisma.$transaction(async (tx) => {
      await bloquearProductosOrdenados(
        tx,
        lineas.map((l) => l.productoId)
      );

      const consecutivo = await generarConsecutivo(tx, 'CP');
      const saldoPendiente = body.modalidad === 'CREDITO' ? totalCompra : D(0);

      const ob = await tx.obligacionCompra.create({
        data: {
          consecutivo,
          fechaOperativa,
          terceroId: body.terceroId,
          origen: 'COMPRA_DIRECTA',
          modalidad: body.modalidad,
          fechaVencimiento: body.modalidad === 'CREDITO' ? addDays(fechaOperativa, body.diasPlazo) : null,
          total: totalCompra.toFixed(2),
          saldoPendiente: saldoPendiente.toFixed(2),
          observaciones: body.observaciones,
          usuarioId: request.user.id,
          detallesDirectos: {
            create: lineas.map((l) => ({
              productoId: l.productoId,
              cantidadBultos: l.cantidadBultos.toFixed(2),
              modoPrecio: l.modoPrecio,
              precioUnitarioRef: l.precioUnitarioRef.toFixed(4),
              descuento: l.descuento.toFixed(2),
              subtotal: l.subtotal.toFixed(2),
            })),
          },
        },
        include: { detallesDirectos: true },
      });

      if (body.modalidad === 'CREDITO') {
        const ter = await tx.tercero.findUniqueOrThrow({ where: { id: body.terceroId } });
        await tx.tercero.update({
          where: { id: body.terceroId },
          data: { saldoPorPagar: roundMoney(D(ter.saldoPorPagar).plus(totalCompra)).toFixed(2) },
        });
      } else {
        await registrarMovimientoCaja(tx, {
          fechaOperativa,
          tipo: 'EGRESO',
          medioPago: body.medioPago ?? 'EFECTIVO',
          categoria: 'COMPRA_CONTADO',
          terceroId: body.terceroId,
          monto: totalCompra.toFixed(2),
          descripcion: `Compra directa ${consecutivo}`,
          entidadOrigen: 'ObligacionCompra',
          entidadOrigenId: ob.id,
          usuarioId: request.user.id,
        });
      }

      // Obligaciones independientes opcionales para Flete y Descargue en compra directa
      const registrarAdicional = async (
        terceroId: number | null | undefined,
        monto: typeof totalCompra,
        origen: 'VIAJE_FLETE' | 'VIAJE_DESCARGUE',
        modalidad: 'CONTADO' | 'CREDITO',
        medioPago: 'EFECTIVO' | 'TRANSFERENCIA' | undefined,
        label: string
      ) => {
        if (!terceroId || monto.lte(0)) return;
        const cpAdic = await generarConsecutivo(tx, 'CP');
        const obAdic = await tx.obligacionCompra.create({
          data: {
            consecutivo: cpAdic,
            fechaOperativa,
            terceroId,
            origen,
            modalidad,
            fechaVencimiento: modalidad === 'CREDITO' ? addDays(fechaOperativa, body.diasPlazo) : null,
            total: monto.toFixed(2),
            saldoPendiente: modalidad === 'CREDITO' ? monto.toFixed(2) : '0.00',
            observaciones: `${label} asociado a ${consecutivo}`,
            usuarioId: request.user.id,
          },
        });
        if (modalidad === 'CREDITO') {
          const t = await tx.tercero.findUniqueOrThrow({ where: { id: terceroId } });
          await tx.tercero.update({
            where: { id: terceroId },
            data: { saldoPorPagar: roundMoney(D(t.saldoPorPagar).plus(monto)).toFixed(2) },
          });
        } else {
          await registrarMovimientoCaja(tx, {
            fechaOperativa,
            tipo: 'EGRESO',
            medioPago: medioPago ?? 'EFECTIVO',
            categoria: 'COMPRA_CONTADO',
            terceroId,
            monto: monto.toFixed(2),
            descripcion: `${label} ${consecutivo}`,
            entidadOrigen: 'ObligacionCompra',
            entidadOrigenId: obAdic.id,
            usuarioId: request.user.id,
          });
        }
      };

      await registrarAdicional(
        body.transportadorId,
        fleteMonto,
        'VIAJE_FLETE',
        body.modalidadFlete ?? 'CONTADO',
        body.medioPagoFlete,
        'Flete compra directa'
      );
      await registrarAdicional(
        body.terceroDescargueId,
        descMonto,
        'VIAJE_DESCARGUE',
        body.modalidadDescargue ?? 'CONTADO',
        body.medioPagoDescargue,
        'Descargue compra directa'
      );

      for (const l of lineas) {
        const valUnit = roundMoney(l.subtotal.div(l.cantidadBultos).plus(adicionalPorBulto));
        await aplicarMovimientoInventario(tx, {
          fechaOperativa,
          productoId: l.productoId,
          tipo: 'ENTRADA_COMPRA',
          deltaBultos: l.cantidadBultos.toFixed(2),
          nuevoValorUnitario: valUnit.toFixed(2),
          entidadOrigen: 'ObligacionCompra',
          entidadOrigenId: ob.id,
          consecutivoRef: consecutivo,
          usuarioId: request.user.id,
        });
      }

      await registrarAuditoria(tx, {
        usuarioId: request.user.id,
        entidad: 'ObligacionCompra',
        entidadId: ob.id,
        accion: 'CREAR_COMPRA_DIRECTA',
        valorNuevo: { consecutivo, total: totalCompra.toFixed(2) },
        ipOrigen: request.ip,
      });

      return ob;
    });

    return reply.status(201).send({ item: created });
  });

  app.post('/obligaciones/:id/anular', async (request) => {
    const { id } = request.params as { id: string };
    const obId = Number(id);
    const body = z
      .object({
        motivo: z.string().min(3),
        modoCajaCerrada: z.enum(['BLOQUEAR', 'REABRIR_FECHA', 'REVERSION_ACTUAL']).default('BLOQUEAR'),
        fechaReversion: z.string().optional(),
      })
      .parse(request.body);

    const anulada = await prisma.$transaction(async (tx) => {
      const ob = await tx.obligacionCompra.findUniqueOrThrow({
        where: { id: obId },
        include: {
          detallesDirectos: true,
          aplicacionesPago: { include: { pagoTercero: true } },
        },
      });
      if (ob.estado === 'ANULADO') {
        throw new AppError('La obligación ya está anulada', 400, 'ALREADY_ANNULLED');
      }
      if (ob.liquidacionViajeId) {
        throw new AppError('Anule el viaje origen desde el módulo de Liquidación de Viajes', 400, 'USE_VIAJE_ANULAR');
      }

      const tienePagosActivos = ob.aplicacionesPago.some((a) => a.pagoTercero.estado === 'ACTIVO');
      const tieneCruce = ob.modalidad === 'CREDITO' && !D(ob.saldoPendiente).eq(D(ob.total));
      if (tienePagosActivos || tieneCruce) {
        throw new AppError(
          'No se puede anular una obligación con pagos o cruces activos asociados',
          409,
          'HAS_ACTIVE_PAYMENTS'
        );
      }

      let fechaKardex = ob.fechaOperativa;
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

      if (ob.detallesDirectos.length > 0) {
        await bloquearProductosOrdenados(
          tx,
          ob.detallesDirectos.map((d) => d.productoId)
        );
        for (const d of ob.detallesDirectos) {
          await aplicarMovimientoInventario(tx, {
            fechaOperativa: fechaKardex,
            productoId: d.productoId,
            tipo: 'ANULACION',
            deltaBultos: D(d.cantidadBultos).neg().toFixed(2),
            entidadOrigen: 'ObligacionCompra',
            entidadOrigenId: ob.id,
            consecutivoRef: ob.consecutivo,
            usuarioId: request.user.id,
          });
        }
      }

      if (ob.modalidad === 'CREDITO') {
        const ter = await tx.tercero.findUniqueOrThrow({ where: { id: ob.terceroId } });
        await tx.tercero.update({
          where: { id: ob.terceroId },
          data: { saldoPorPagar: roundMoney(D(ter.saldoPorPagar).minus(ob.saldoPendiente)).toFixed(2) },
        });
      }

      if (ob.origen === 'CORTE_GANANCIA') {
        await tx.corteGanancia.updateMany({
          where: { obligacionCompraId: ob.id, estado: 'ACTIVO' },
          data: { estado: 'ANULADO' },
        });
      }

      const res = await tx.obligacionCompra.update({
        where: { id: ob.id },
        data: { estado: 'ANULADO', motivoAnulacion: body.motivo, saldoPendiente: '0.00' },
      });

      await registrarAuditoria(tx, {
        usuarioId: request.user.id,
        entidad: 'ObligacionCompra',
        entidadId: ob.id,
        accion: 'ANULAR',
        motivo: body.motivo,
        ipOrigen: request.ip,
      });

      return res;
    });

    return { item: anulada };
  });
}

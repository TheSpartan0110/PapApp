import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { prisma } from '../../config/prisma.js';
import { authenticate } from '../../plugins/auth.js';
import { AppError } from '../../plugins/errorHandler.js';
import { D, roundMoney } from '../../utils/decimal.js';
import { parseFechaOperativa } from '../../utils/fecha.js';
import { generarConsecutivo } from '../../utils/consecutivo.js';
import { registrarAuditoria } from '../auditoria/auditoria.service.js';

const cruceSchema = z.object({
  fechaOperativa: z.string().optional(),
  terceroId: z.coerce.number().int().positive(),
  montoCruzar: z.coerce.number().positive(),
  observaciones: z.string().max(300).optional(),
  facturasManuales: z
    .array(z.object({ ventaId: z.coerce.number().int().positive(), monto: z.coerce.number().positive() }))
    .optional(),
  obligacionesManuales: z
    .array(
      z.object({
        obligacionCompraId: z.coerce.number().int().positive(),
        monto: z.coerce.number().positive(),
      })
    )
    .optional(),
});

export async function crucesRoutes(app: FastifyInstance) {
  app.addHook('onRequest', authenticate);

  app.get('/', async () => {
    const items = await prisma.cruceCuentasTercero.findMany({
      include: {
        tercero: { select: { id: true, codigo: true, nombre: true } },
      },
      orderBy: { id: 'desc' },
      take: 100,
    });
    return { items };
  });

  app.post('/', async (request, reply) => {
    const body = cruceSchema.parse(request.body);
    const fechaOperativa = parseFechaOperativa(body.fechaOperativa);
    const montoSolicitado = roundMoney(body.montoCruzar);

    const created = await prisma.$transaction(async (tx) => {
      const tercero = await tx.tercero.findUniqueOrThrow({ where: { id: body.terceroId } });
      const cxc = D(tercero.saldoPorCobrar);
      const cxp = D(tercero.saldoPorPagar);
      const maximo = cxc.lt(cxp) ? cxc : cxp;

      if (montoSolicitado.gt(maximo)) {
        throw new AppError(
          `El monto a cruzar ($${montoSolicitado.toFixed(2)}) supera el mínimo disponible entre CxC ($${cxc.toFixed(2)}) y CxP ($${cxp.toFixed(2)}).`,
          400,
          'CROSS_EXCEEDS_BALANCE'
        );
      }

      const ventas =
        body.facturasManuales && body.facturasManuales.length > 0
          ? await tx.venta.findMany({
              where: {
                id: { in: body.facturasManuales.map((f) => f.ventaId) },
                terceroClienteId: tercero.id,
                estado: 'ACTIVO',
                saldoPendiente: { gt: 0 },
              },
            })
          : await tx.venta.findMany({
              where: { terceroClienteId: tercero.id, estado: 'ACTIVO', saldoPendiente: { gt: 0 } },
              orderBy: [{ fechaOperativa: 'asc' }, { id: 'asc' }],
            });

      const obligaciones =
        body.obligacionesManuales && body.obligacionesManuales.length > 0
          ? await tx.obligacionCompra.findMany({
              where: {
                id: { in: body.obligacionesManuales.map((o) => o.obligacionCompraId) },
                terceroId: tercero.id,
                estado: 'ACTIVO',
                saldoPendiente: { gt: 0 },
              },
            })
          : await tx.obligacionCompra.findMany({
              where: { terceroId: tercero.id, estado: 'ACTIVO', saldoPendiente: { gt: 0 } },
              orderBy: [{ fechaOperativa: 'asc' }, { id: 'asc' }],
            });

      const mapFactManual = new Map((body.facturasManuales ?? []).map((f) => [f.ventaId, roundMoney(f.monto)]));
      const mapObManual = new Map((body.obligacionesManuales ?? []).map((o) => [o.obligacionCompraId, roundMoney(o.monto)]));

      let restCxc = montoSolicitado;
      const facturasAfectadas: Array<{ ventaId: number; consecutivo: string; monto: string }> = [];
      for (const v of ventas) {
        if (restCxc.lte(0)) break;
        const s = D(v.saldoPendiente);
        const tope = mapFactManual.size > 0 ? mapFactManual.get(v.id) ?? D(0) : s;
        const disp = s.lt(tope) ? s : tope;
        const appMonto = restCxc.gte(disp) ? disp : restCxc;
        if (appMonto.lte(0)) continue;
        await tx.venta.update({
          where: { id: v.id },
          data: { saldoPendiente: roundMoney(s.minus(appMonto)).toFixed(2) },
        });
        facturasAfectadas.push({ ventaId: v.id, consecutivo: v.consecutivo, monto: appMonto.toFixed(2) });
        restCxc = roundMoney(restCxc.minus(appMonto));
      }

      if (restCxc.gt(0)) {
        throw new AppError('Las facturas seleccionadas no cubren el monto solicitado para el cruce', 400, 'INSUFFICIENT_SELECTED_CXC');
      }

      let restCxp = montoSolicitado;
      const obligacionesAfectadas: Array<{ obligacionId: number; consecutivo: string; monto: string }> = [];
      for (const o of obligaciones) {
        if (restCxp.lte(0)) break;
        const s = D(o.saldoPendiente);
        const tope = mapObManual.size > 0 ? mapObManual.get(o.id) ?? D(0) : s;
        const disp = s.lt(tope) ? s : tope;
        const appMonto = restCxp.gte(disp) ? disp : restCxp;
        if (appMonto.lte(0)) continue;
        await tx.obligacionCompra.update({
          where: { id: o.id },
          data: { saldoPendiente: roundMoney(s.minus(appMonto)).toFixed(2) },
        });
        obligacionesAfectadas.push({
          obligacionId: o.id,
          consecutivo: o.consecutivo,
          monto: appMonto.toFixed(2),
        });
        restCxp = roundMoney(restCxp.minus(appMonto));
      }

      if (restCxp.gt(0)) {
        throw new AppError('Las obligaciones seleccionadas no cubren el monto solicitado para el cruce', 400, 'INSUFFICIENT_SELECTED_CXP');
      }

      await tx.tercero.update({
        where: { id: tercero.id },
        data: {
          saldoPorCobrar: roundMoney(cxc.minus(montoSolicitado)).toFixed(2),
          saldoPorPagar: roundMoney(cxp.minus(montoSolicitado)).toFixed(2),
        },
      });

      const consecutivo = await generarConsecutivo(tx, 'CR');
      const cruce = await tx.cruceCuentasTercero.create({
        data: {
          consecutivo,
          fechaOperativa,
          terceroId: tercero.id,
          montoCruzado: montoSolicitado.toFixed(2),
          detalleCruce: { facturasAfectadas, obligacionesAfectadas },
          observaciones: body.observaciones,
          usuarioId: request.user.id,
        },
      });

      await registrarAuditoria(tx, {
        usuarioId: request.user.id,
        entidad: 'CruceCuentasTercero',
        entidadId: cruce.id,
        accion: 'CREAR',
        valorNuevo: { consecutivo, montoCruzado: montoSolicitado.toFixed(2) },
        ipOrigen: request.ip,
      });

      return cruce;
    });

    return reply.status(201).send({ item: created });
  });

  app.post('/:id/anular', async (request) => {
    const { id } = request.params as { id: string };
    const { motivo } = z.object({ motivo: z.string().min(3) }).parse(request.body);

    const anulado = await prisma.$transaction(async (tx) => {
      const cruce = await tx.cruceCuentasTercero.findUniqueOrThrow({ where: { id: Number(id) } });
      if (cruce.estado === 'ANULADO') {
        throw new AppError('El cruce ya está anulado', 400, 'ALREADY_ANNULLED');
      }

      const detalle = cruce.detalleCruce as {
        facturasAfectadas: Array<{ ventaId: number; monto: string }>;
        obligacionesAfectadas: Array<{ obligacionId: number; monto: string }>;
      };

      for (const f of detalle.facturasAfectadas ?? []) {
        const v = await tx.venta.findUniqueOrThrow({ where: { id: f.ventaId } });
        await tx.venta.update({
          where: { id: v.id },
          data: { saldoPendiente: roundMoney(D(v.saldoPendiente).plus(f.monto)).toFixed(2) },
        });
      }

      for (const o of detalle.obligacionesAfectadas ?? []) {
        const ob = await tx.obligacionCompra.findUniqueOrThrow({ where: { id: o.obligacionId } });
        await tx.obligacionCompra.update({
          where: { id: ob.id },
          data: { saldoPendiente: roundMoney(D(ob.saldoPendiente).plus(o.monto)).toFixed(2) },
        });
      }

      const ter = await tx.tercero.findUniqueOrThrow({ where: { id: cruce.terceroId } });
      await tx.tercero.update({
        where: { id: ter.id },
        data: {
          saldoPorCobrar: roundMoney(D(ter.saldoPorCobrar).plus(cruce.montoCruzado)).toFixed(2),
          saldoPorPagar: roundMoney(D(ter.saldoPorPagar).plus(cruce.montoCruzado)).toFixed(2),
        },
      });

      const upd = await tx.cruceCuentasTercero.update({
        where: { id: cruce.id },
        data: { estado: 'ANULADO', motivoAnulacion: motivo },
      });

      await registrarAuditoria(tx, {
        usuarioId: request.user.id,
        entidad: 'CruceCuentasTercero',
        entidadId: cruce.id,
        accion: 'ANULAR',
        motivo,
        ipOrigen: request.ip,
      });

      return upd;
    });

    return { item: anulado };
  });
}

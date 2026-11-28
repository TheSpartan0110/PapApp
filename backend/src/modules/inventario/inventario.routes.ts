import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { prisma } from '../../config/prisma.js';
import { authenticate } from '../../plugins/auth.js';
import { AppError } from '../../plugins/errorHandler.js';
import { D, roundBultos, roundMoney } from '../../utils/decimal.js';
import { parseFechaOperativa } from '../../utils/fecha.js';
import { generarConsecutivo } from '../../utils/consecutivo.js';
import { registrarAuditoria } from '../auditoria/auditoria.service.js';
import {
  aplicarMovimientoInventario,
  bloquearProductosOrdenados,
  obtenerStockHistoricoEnFecha,
} from '../../services/kardex.service.js';

const reclasificacionSchema = z.object({
  fechaOperativa: z.string().optional(),
  variedadId: z.coerce.number().int().positive().nullable().optional(),
  motivo: z.string().optional(),
  observaciones: z.string().max(500).optional(),
  detalles: z
    .array(
      z.object({
        productoId: z.coerce.number().int().positive(),
        deltaBultos: z.coerce.number().refine((v) => v !== 0, 'El delta no puede ser 0'),
      })
    )
    .min(1),
});

const fotoSchema = z.object({
  fechaOperativa: z.string().optional(),
  observaciones: z.string().max(500).optional(),
  precios: z
    .array(
      z.object({
        productoId: z.coerce.number().int().positive(),
        valorUnitario: z.coerce.number().min(0),
      })
    )
    .default([]),
});

export async function inventarioRoutes(app: FastifyInstance) {
  app.addHook('onRequest', authenticate);

  app.get('/kardex', async (request) => {
    const q = request.query as { productoId?: string; desde?: string; hasta?: string; limit?: string };
    const where: Record<string, unknown> = {};
    if (q.productoId) where.productoId = Number(q.productoId);
    if (q.desde || q.hasta) {
      where.fechaOperativa = {
        ...(q.desde ? { gte: parseFechaOperativa(q.desde) } : {}),
        ...(q.hasta ? { lte: parseFechaOperativa(q.hasta) } : {}),
      };
    }

    const items = await prisma.movimientoInventario.findMany({
      where,
      include: {
        producto: { select: { id: true, codigo: true, nombre: true, pesoBultoKg: true } },
        usuario: { select: { username: true, nombre: true } },
      },
      orderBy: { id: 'desc' },
      take: Math.min(Number(q.limit) || 200, 500),
    });
    return { items };
  });

  app.get('/reclasificaciones', async () => {
    const items = await prisma.reclasificacionInventario.findMany({
      include: {
        variedad: true,
        detalles: { include: { producto: { select: { id: true, codigo: true, nombre: true } } } },
      },
      orderBy: { id: 'desc' },
      take: 120,
    });
    return { items };
  });

  app.post('/reclasificaciones', async (request, reply) => {
    const body = reclasificacionSchema.parse(request.body);
    const fechaOperativa = parseFechaOperativa(body.fechaOperativa);

    const deltaNeto = body.detalles.reduce(
      (acc, d) => roundBultos(acc.plus(d.deltaBultos)),
      D(0)
    );

    const tipoResultado = deltaNeto.eq(0)
      ? 'RECLASIFICACION_PURA'
      : deltaNeto.lt(0)
      ? 'MERMA_BODEGA'
      : 'AJUSTE_POSITIVO';

    if (tipoResultado !== 'RECLASIFICACION_PURA' && (!body.motivo || body.motivo.trim().length < 3)) {
      throw new AppError(
        'Cuando el balance neto es distinto de cero (merma o ajuste positivo) debe indicar un motivo obligatorio.',
        400,
        'MOTIVO_REQUERIDO'
      );
    }

    const created = await prisma.$transaction(async (tx) => {
      await bloquearProductosOrdenados(
        tx,
        body.detalles.map((d) => d.productoId)
      );

      const consecutivo = await generarConsecutivo(tx, 'RI');

      const rec = await tx.reclasificacionInventario.create({
        data: {
          consecutivo,
          fechaOperativa,
          variedadId: body.variedadId ?? null,
          deltaNetoBultos: deltaNeto.toFixed(2),
          tipoResultado,
          motivo: body.motivo?.trim() ?? null,
          observaciones: body.observaciones ?? null,
          usuarioId: request.user.id,
        },
      });

      const tipoKardex = tipoResultado === 'MERMA_BODEGA' ? 'MERMA' : 'RECLASIFICACION';

      for (const d of body.detalles) {
        const resKardex = await aplicarMovimientoInventario(tx, {
          fechaOperativa,
          productoId: d.productoId,
          tipo: tipoKardex,
          deltaBultos: roundBultos(d.deltaBultos).toFixed(2),
          entidadOrigen: 'ReclasificacionInventario',
          entidadOrigenId: rec.id,
          consecutivoRef: consecutivo,
          usuarioId: request.user.id,
        });

        await tx.detalleReclasificacion.create({
          data: {
            reclasificacionId: rec.id,
            productoId: d.productoId,
            deltaBultos: roundBultos(d.deltaBultos).toFixed(2),
            stockAntes: resKardex.stockAntes,
            stockDespues: resKardex.stockDespues,
          },
        });
      }

      await registrarAuditoria(tx, {
        usuarioId: request.user.id,
        entidad: 'ReclasificacionInventario',
        entidadId: rec.id,
        accion: 'CREAR',
        valorNuevo: { consecutivo, tipoResultado, deltaNeto: deltaNeto.toFixed(2) },
        motivo: body.motivo,
        ipOrigen: request.ip,
      });

      return tx.reclasificacionInventario.findUniqueOrThrow({
        where: { id: rec.id },
        include: { detalles: { include: { producto: true } } },
      });
    });

    return reply.status(201).send({ item: created });
  });

  app.post('/reclasificaciones/:id/anular', async (request) => {
    const { id } = request.params as { id: string };
    const { motivo } = z.object({ motivo: z.string().min(3) }).parse(request.body);

    const res = await prisma.$transaction(async (tx) => {
      const rec = await tx.reclasificacionInventario.findUniqueOrThrow({
        where: { id: Number(id) },
        include: { detalles: true },
      });
      if (rec.estado === 'ANULADO') {
        throw new AppError('La reclasificación ya está anulada', 400, 'ALREADY_ANNULLED');
      }

      await bloquearProductosOrdenados(
        tx,
        rec.detalles.map((d) => d.productoId)
      );

      for (const d of rec.detalles) {
        await aplicarMovimientoInventario(tx, {
          fechaOperativa: rec.fechaOperativa,
          productoId: d.productoId,
          tipo: 'ANULACION',
          deltaBultos: D(d.deltaBultos).neg().toFixed(2),
          entidadOrigen: 'ReclasificacionInventario',
          entidadOrigenId: rec.id,
          consecutivoRef: rec.consecutivo,
          usuarioId: request.user.id,
        });
      }

      const upd = await tx.reclasificacionInventario.update({
        where: { id: rec.id },
        data: { estado: 'ANULADO', motivoAnulacion: motivo },
      });

      await registrarAuditoria(tx, {
        usuarioId: request.user.id,
        entidad: 'ReclasificacionInventario',
        entidadId: rec.id,
        accion: 'ANULAR',
        motivo,
        ipOrigen: request.ip,
      });

      return upd;
    });

    return { item: res };
  });

  app.get('/fotos', async () => {
    const items = await prisma.fotoInventario.findMany({
      include: {
        actualizadoPor: { select: { username: true, nombre: true } },
        detalles: { include: { producto: { select: { id: true, codigo: true, nombre: true, pesoBultoKg: true } } } },
      },
      orderBy: { fechaOperativa: 'desc' },
      take: 90,
    });
    return { items };
  });

  /**
   * Vista previa editable para Cierre Diario o Foto manual: devuelve existencias exactas en fechaOperativa.
   */
  app.get('/fotos/preview', async (request) => {
    const q = request.query as { fecha?: string };
    const fechaOperativa = parseFechaOperativa(q.fecha);

    const preview = await prisma.$transaction(async (tx) => {
      const stockMap = await obtenerStockHistoricoEnFecha(tx, fechaOperativa);
      const productos = await tx.producto.findMany({
        where: { id: { in: Array.from(stockMap.keys()) } },
        orderBy: { codigo: 'asc' },
      });

      const fotoExistente = await tx.fotoInventario.findUnique({
        where: { fechaOperativa },
        include: { detalles: true },
      });
      const prevPrecioMap = new Map(
        (fotoExistente?.detalles ?? []).map((d) => [d.productoId, d.valorUnitario.toString()])
      );

      let totalBultos = D(0);
      let valorTotal = D(0);

      const items = productos.map((p) => {
        const bultos = stockMap.get(p.id) ?? D(0);
        const valUnit = D(prevPrecioMap.get(p.id) ?? p.valorUnitarioVigente);
        const sub = roundMoney(bultos.mul(valUnit));
        totalBultos = roundBultos(totalBultos.plus(bultos));
        valorTotal = roundMoney(valorTotal.plus(sub));
        return {
          productoId: p.id,
          codigo: p.codigo,
          nombre: p.nombre,
          pesoBultoKg: p.pesoBultoKg,
          stockBultos: bultos.toFixed(2),
          valorUnitario: valUnit.toFixed(2),
          subtotal: sub.toFixed(2),
        };
      });

      return {
        fechaOperativa: fechaOperativa.toISOString().slice(0, 10),
        totalBultos: totalBultos.toFixed(2),
        valorTotal: valorTotal.toFixed(2),
        items,
      };
    });

    return preview;
  });

  app.post('/fotos', async (request, reply) => {
    const body = fotoSchema.parse(request.body);
    const fechaOperativa = parseFechaOperativa(body.fechaOperativa);
    const overrideMap = new Map(body.precios.map((p) => [p.productoId, roundMoney(p.valorUnitario)]));

    const foto = await prisma.$transaction(async (tx) => {
      const stockMap = await obtenerStockHistoricoEnFecha(tx, fechaOperativa);
      const productoIds = Array.from(stockMap.keys());
      const productos = await tx.producto.findMany({
        where: { id: { in: productoIds } },
        orderBy: { codigo: 'asc' },
      });

      let totalBultos = D(0);
      let valorTotal = D(0);
      const detalles: Array<{
        productoId: number;
        stockBultos: string;
        valorUnitario: string;
        subtotalValor: string;
      }> = [];

      for (const p of productos) {
        const stock = stockMap.get(p.id) ?? D(0);
        const valUnit = overrideMap.get(p.id) ?? D(p.valorUnitarioVigente);

        if (overrideMap.has(p.id)) {
          await tx.producto.update({
            where: { id: p.id },
            data: { valorUnitarioVigente: valUnit.toFixed(2) },
          });
        }

        if (stock.gt(0)) {
          const sub = roundMoney(stock.mul(valUnit));
          totalBultos = roundBultos(totalBultos.plus(stock));
          valorTotal = roundMoney(valorTotal.plus(sub));
          detalles.push({
            productoId: p.id,
            stockBultos: stock.toFixed(2),
            valorUnitario: valUnit.toFixed(2),
            subtotalValor: sub.toFixed(2),
          });
        }
      }

      const existente = await tx.fotoInventario.findUnique({ where: { fechaOperativa } });
      let saved;
      if (existente) {
        await tx.detalleFotoInventario.deleteMany({ where: { fotoInventarioId: existente.id } });
        saved = await tx.fotoInventario.update({
          where: { id: existente.id },
          data: {
            totalBultos: totalBultos.toFixed(2),
            valorTotalInventario: valorTotal.toFixed(2),
            observaciones: body.observaciones ?? existente.observaciones,
            actualizadoPorId: request.user.id,
            detalles: { create: detalles },
          },
          include: { detalles: { include: { producto: true } } },
        });
      } else {
        saved = await tx.fotoInventario.create({
          data: {
            fechaOperativa,
            totalBultos: totalBultos.toFixed(2),
            valorTotalInventario: valorTotal.toFixed(2),
            observaciones: body.observaciones,
            actualizadoPorId: request.user.id,
            detalles: { create: detalles },
          },
          include: { detalles: { include: { producto: true } } },
        });
      }

      await registrarAuditoria(tx, {
        usuarioId: request.user.id,
        entidad: 'FotoInventario',
        entidadId: saved.id,
        accion: existente ? 'ACTUALIZAR_FOTO' : 'CREAR_FOTO',
        valorNuevo: {
          fechaOperativa: fechaOperativa.toISOString().slice(0, 10),
          totalBultos: totalBultos.toFixed(2),
          valorTotal: valorTotal.toFixed(2),
        },
        ipOrigen: request.ip,
      });

      return saved;
    });

    return reply.status(201).send({ item: foto });
  });
}

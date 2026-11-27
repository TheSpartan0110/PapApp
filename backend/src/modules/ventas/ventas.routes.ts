import { Prisma } from '@prisma/client';
import { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { NotFoundError } from '../../utils/errors.js';
import { obtenerFechaHoyLocal, parseFechaOperativa } from '../../utils/fechas.js';
import {
  anularOperacionVentaSchema,
  crearDevolucionVentaSchema,
  crearVentaSchema,
  filtroVentasSchema,
} from './ventas.schemas.js';
import {
  anularDevolucionVenta,
  anularVenta,
  registrarDevolucionVenta,
  registrarVenta,
  serializarDevolucionVenta,
  serializarVenta,
} from './ventas.service.js';

const idParamSchema = z.object({ id: z.string().uuid() });

export async function ventasRoutes(app: FastifyInstance): Promise<void> {
  app.addHook('onRequest', app.authenticate);

  app.get('/api/ventas', async (request) => {
    const query = filtroVentasSchema.parse(request.query);
    const where: Prisma.VentaWhereInput = {};

    if (query.clienteId) where.clienteId = query.clienteId;
    if (query.modalidadPago) where.modalidadPago = query.modalidadPago;
    if (query.estado) where.estado = query.estado;
    if (query.vendedorReferencia) {
      where.vendedorReferencia = { contains: query.vendedorReferencia, mode: 'insensitive' };
    }
    if (query.soloConSaldo) {
      where.saldoPendiente = { gt: 0 };
    }

    const fechaHoy = parseFechaOperativa(obtenerFechaHoyLocal());

    const items = await app.prisma.venta.findMany({
      where,
      take: query.limite,
      orderBy: [{ fechaOperativa: 'desc' }, { fecha: 'desc' }],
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

    return { items: items.map((v) => serializarVenta(v, fechaHoy)) };
  });

  app.get('/api/ventas/:id', async (request) => {
    const { id } = idParamSchema.parse(request.params);
    const fechaHoy = parseFechaOperativa(obtenerFechaHoyLocal());

    const venta = await app.prisma.venta.findUnique({
      where: { id },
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
        devoluciones: {
          orderBy: { fecha: 'desc' },
          include: {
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
        },
      },
    });

    if (!venta) {
      throw new NotFoundError('Venta no encontrada.');
    }

    return { venta: serializarVenta(venta, fechaHoy) };
  });

  app.post('/api/ventas', async (request, reply) => {
    const body = crearVentaSchema.parse(request.body);
    const venta = await registrarVenta(app.prisma, body, {
      usuarioId: request.user.sub,
      ipOrigen: request.ip,
    });
    return reply.status(201).send({ venta });
  });

  app.post('/api/ventas/:id/anular', async (request) => {
    const { id } = idParamSchema.parse(request.params);
    const body = anularOperacionVentaSchema.parse(request.body);
    const venta = await anularVenta(app.prisma, id, body.motivo, {
      usuarioId: request.user.sub,
      ipOrigen: request.ip,
    });
    return { venta };
  });

  // ==========================================================================
  // DEVOLUCIONES DE VENTA (DV-######)
  // ==========================================================================

  app.get('/api/ventas/devoluciones/listado', async () => {
    const items = await app.prisma.devolucionVenta.findMany({
      take: 60,
      orderBy: [{ fechaOperativa: 'desc' }, { fecha: 'desc' }],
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

    return { items: items.map(serializarDevolucionVenta) };
  });

  app.post('/api/ventas/devoluciones', async (request, reply) => {
    const body = crearDevolucionVentaSchema.parse(request.body);
    const devolucion = await registrarDevolucionVenta(app.prisma, body, {
      usuarioId: request.user.sub,
      ipOrigen: request.ip,
    });
    return reply.status(201).send({ devolucion });
  });

  app.post('/api/ventas/devoluciones/:id/anular', async (request) => {
    const { id } = idParamSchema.parse(request.params);
    const body = anularOperacionVentaSchema.parse(request.body);
    const devolucion = await anularDevolucionVenta(app.prisma, id, body.motivo, {
      usuarioId: request.user.sub,
      ipOrigen: request.ip,
    });
    return { devolucion };
  });
}

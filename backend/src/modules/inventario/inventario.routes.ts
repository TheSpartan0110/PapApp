import { Prisma } from '@prisma/client';
import { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { NotFoundError } from '../../utils/errors.js';
import {
  anularClasificacionInventario,
  registrarClasificacionInventario,
  serializarClasificacion,
} from './clasificaciones.service.js';
import {
  anularOperacionInventarioSchema,
  crearAjustePositivoSchema,
  crearClasificacionSchema,
  crearMermaSchema,
  filtroKardexSchema,
  filtroListadoSimpleSchema,
} from './inventario.schemas.js';
import {
  anularMerma,
  registrarAjustePositivo,
  registrarMerma,
  serializarMerma,
  serializarMovimientoInventario,
} from './inventario.service.js';

const idParamSchema = z.object({ id: z.string().uuid() });

export async function inventarioRoutes(app: FastifyInstance): Promise<void> {
  app.addHook('onRequest', app.authenticate);

  app.get('/api/inventario/kardex', async (request) => {
    const query = filtroKardexSchema.parse(request.query);
    const where: Prisma.MovimientoInventarioWhereInput = {};
    if (query.productoId) where.productoId = query.productoId;
    if (query.tipo) where.tipo = query.tipo;

    const items = await app.prisma.movimientoInventario.findMany({
      where,
      take: query.limite,
      orderBy: { fecha: 'desc' },
      include: {
        producto: { select: { id: true, nombre: true, variedad: true, pesoBultoKg: true } },
        usuario: { select: { id: true, username: true, nombre: true } },
      },
    });

    return { items: items.map(serializarMovimientoInventario) };
  });

  app.get('/api/inventario/clasificaciones', async (request) => {
    const query = filtroListadoSimpleSchema.parse(request.query);
    const where: Prisma.ClasificacionInventarioWhereInput = {};
    if (query.productoId) where.productoOrigenId = query.productoId;

    const items = await app.prisma.clasificacionInventario.findMany({
      where,
      take: query.limite,
      orderBy: { fecha: 'desc' },
      include: {
        productoOrigen: { select: { id: true, nombre: true, variedad: true, tipo: true } },
        usuario: { select: { id: true, username: true, nombre: true } },
        detalles: {
          include: {
            productoDestino: { select: { id: true, nombre: true, variedad: true, tipo: true } },
          },
        },
      },
    });

    return { items: items.map(serializarClasificacion) };
  });

  app.get('/api/inventario/clasificaciones/:id', async (request) => {
    const { id } = idParamSchema.parse(request.params);
    const item = await app.prisma.clasificacionInventario.findUnique({
      where: { id },
      include: {
        productoOrigen: { select: { id: true, nombre: true, variedad: true, tipo: true } },
        usuario: { select: { id: true, username: true, nombre: true } },
        detalles: {
          include: {
            productoDestino: { select: { id: true, nombre: true, variedad: true, tipo: true } },
          },
        },
      },
    });

    if (!item) {
      throw new NotFoundError('Clasificación no encontrada.');
    }

    return { clasificacion: serializarClasificacion(item) };
  });

  app.post('/api/inventario/clasificaciones', async (request, reply) => {
    const body = crearClasificacionSchema.parse(request.body);
    const clasificacion = await registrarClasificacionInventario(app.prisma, body, {
      usuarioId: request.user.sub,
      ipOrigen: request.ip,
    });

    return reply.status(201).send({ clasificacion });
  });

  app.post('/api/inventario/clasificaciones/:id/anular', async (request) => {
    const { id } = idParamSchema.parse(request.params);
    const body = anularOperacionInventarioSchema.parse(request.body);
    const clasificacion = await anularClasificacionInventario(app.prisma, id, body.motivo, {
      usuarioId: request.user.sub,
      ipOrigen: request.ip,
    });
    return { clasificacion };
  });

  app.get('/api/inventario/mermas', async (request) => {
    const query = filtroListadoSimpleSchema.parse(request.query);
    const where: Prisma.MermaWhereInput = {};
    if (query.productoId) where.productoId = query.productoId;

    const items = await app.prisma.merma.findMany({
      where,
      take: query.limite,
      orderBy: { fecha: 'desc' },
      include: {
        producto: { select: { id: true, nombre: true, variedad: true } },
        usuario: { select: { id: true, username: true, nombre: true } },
      },
    });

    return { items: items.map(serializarMerma) };
  });

  app.post('/api/inventario/mermas', async (request, reply) => {
    const body = crearMermaSchema.parse(request.body);
    const merma = await registrarMerma(app.prisma, body, {
      usuarioId: request.user.sub,
      ipOrigen: request.ip,
    });

    return reply.status(201).send({ merma });
  });

  app.post('/api/inventario/mermas/:id/anular', async (request) => {
    const { id } = idParamSchema.parse(request.params);
    const body = anularOperacionInventarioSchema.parse(request.body);
    const merma = await anularMerma(app.prisma, id, body.motivo, {
      usuarioId: request.user.sub,
      ipOrigen: request.ip,
    });
    return { merma };
  });

  app.post('/api/inventario/ajustes-positivos', async (request, reply) => {
    const body = crearAjustePositivoSchema.parse(request.body);
    const movimiento = await registrarAjustePositivo(app.prisma, body, {
      usuarioId: request.user.sub,
      ipOrigen: request.ip,
    });

    return reply.status(201).send({ movimiento });
  });
}

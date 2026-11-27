import { Prisma } from '@prisma/client';
import { FastifyInstance } from 'fastify';
import { z } from 'zod';
import {
  anularAbonoClienteSchema,
  crearAbonoClienteSchema,
  filtroAbonosClienteSchema,
} from './cartera.schemas.js';
import {
  anularAbonoCliente,
  obtenerEstadoCuentaCliente,
  obtenerResumenCartera,
  registrarAbonoCliente,
  serializarAbonoCliente,
} from './cartera.service.js';

const idParamSchema = z.object({ id: z.string().uuid() });

export async function carteraRoutes(app: FastifyInstance): Promise<void> {
  app.addHook('onRequest', app.authenticate);

  app.get('/api/cartera/resumen', async () => {
    return obtenerResumenCartera(app.prisma);
  });

  app.get('/api/clientes/:id/estado-cuenta', async (request) => {
    const { id } = idParamSchema.parse(request.params);
    return obtenerEstadoCuentaCliente(app.prisma, id);
  });

  app.get('/api/cartera/abonos', async (request) => {
    const query = filtroAbonosClienteSchema.parse(request.query);
    const where: Prisma.AbonoClienteWhereInput = {};
    if (query.clienteId) where.clienteId = query.clienteId;

    const items = await app.prisma.abonoCliente.findMany({
      where,
      take: query.limite,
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
    });

    return { items: items.map(serializarAbonoCliente) };
  });

  app.post('/api/cartera/abonos', async (request, reply) => {
    const body = crearAbonoClienteSchema.parse(request.body);
    const abono = await registrarAbonoCliente(app.prisma, body, {
      usuarioId: request.user.sub,
      ipOrigen: request.ip,
    });
    return reply.status(201).send({ abono });
  });

  app.post('/api/cartera/abonos/:id/anular', async (request) => {
    const { id } = idParamSchema.parse(request.params);
    const body = anularAbonoClienteSchema.parse(request.body);
    const abono = await anularAbonoCliente(app.prisma, id, body.motivo, {
      usuarioId: request.user.sub,
      ipOrigen: request.ip,
    });
    return { abono };
  });
}

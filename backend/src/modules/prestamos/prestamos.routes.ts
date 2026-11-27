import { Prisma } from '@prisma/client';
import { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { NotFoundError } from '../../utils/errors.js';
import {
  crearPrestamoSchema,
  filtroPrestamosSchema,
  motivoReversionPrestamoSchema,
  registrarPagoPrestamoSchema,
} from './prestamos.schemas.js';
import {
  anularPrestamo,
  crearPrestamo,
  registrarPagoPrestamo,
  revertirCuotaPrestamo,
  serializarPrestamo,
} from './prestamos.service.js';

const idParamSchema = z.object({ id: z.string().uuid() });
const movParamsSchema = z.object({
  id: z.string().uuid(),
  movId: z.string().uuid(),
});

export async function prestamosRoutes(app: FastifyInstance): Promise<void> {
  app.addHook('onRequest', app.authenticate);

  app.get('/api/prestamos', async (request) => {
    const query = filtroPrestamosSchema.parse(request.query);
    const where: Prisma.PrestamoWhereInput = {};
    if (query.tipo) where.tipo = query.tipo;
    if (query.estado) where.estado = query.estado;

    const items = await app.prisma.prestamo.findMany({
      where,
      take: query.limite,
      orderBy: [{ estado: 'asc' }, { fechaInicio: 'desc' }],
      include: {
        usuario: { select: { id: true, username: true, nombre: true } },
        movimientos: {
          orderBy: { fecha: 'desc' },
          include: { usuario: { select: { id: true, username: true, nombre: true } } },
        },
      },
    });

    return { items: items.map(serializarPrestamo) };
  });

  app.get('/api/prestamos/:id', async (request) => {
    const { id } = idParamSchema.parse(request.params);
    const prestamo = await app.prisma.prestamo.findUnique({
      where: { id },
      include: {
        usuario: { select: { id: true, username: true, nombre: true } },
        movimientos: {
          orderBy: { fecha: 'desc' },
          include: { usuario: { select: { id: true, username: true, nombre: true } } },
        },
      },
    });

    if (!prestamo) {
      throw new NotFoundError('Préstamo no encontrado.');
    }

    return { prestamo: serializarPrestamo(prestamo) };
  });

  app.post('/api/prestamos', async (request, reply) => {
    const body = crearPrestamoSchema.parse(request.body);
    const prestamo = await crearPrestamo(app.prisma, body, {
      usuarioId: request.user.sub,
      ipOrigen: request.ip,
    });

    return reply.status(201).send({ prestamo });
  });

  app.post('/api/prestamos/:id/pagos', async (request) => {
    const { id } = idParamSchema.parse(request.params);
    const body = registrarPagoPrestamoSchema.parse(request.body);
    const prestamo = await registrarPagoPrestamo(app.prisma, id, body, {
      usuarioId: request.user.sub,
      ipOrigen: request.ip,
    });

    return { prestamo };
  });

  app.post('/api/prestamos/:id/movimientos/:movId/revertir', async (request) => {
    const { id, movId } = movParamsSchema.parse(request.params);
    const body = motivoReversionPrestamoSchema.parse(request.body);
    const prestamo = await revertirCuotaPrestamo(app.prisma, id, movId, body.motivo, {
      usuarioId: request.user.sub,
      ipOrigen: request.ip,
    });

    return { prestamo };
  });

  app.post('/api/prestamos/:id/anular', async (request) => {
    const { id } = idParamSchema.parse(request.params);
    const body = motivoReversionPrestamoSchema.parse(request.body);
    const prestamo = await anularPrestamo(app.prisma, id, body.motivo, {
      usuarioId: request.user.sub,
      ipOrigen: request.ip,
    });

    return { prestamo };
  });
}

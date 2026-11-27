import { AccionAuditoria, Prisma } from '@prisma/client';
import { FastifyInstance } from 'fastify';
import { z } from 'zod';

const filtroAuditoriaSchema = z.object({
  entidad: z.string().trim().optional(),
  usuarioId: z.string().uuid().optional(),
  accion: z.nativeEnum(AccionAuditoria).optional(),
  desde: z.string().optional(),
  hasta: z.string().optional(),
  busqueda: z.string().trim().optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(200).default(50),
});

export async function auditoriaRoutes(app: FastifyInstance): Promise<void> {
  app.addHook('onRequest', app.authenticate);

  app.get('/api/auditoria', async (request) => {
    const query = filtroAuditoriaSchema.parse(request.query);
    const where: Prisma.AuditoriaWhereInput = {};

    if (query.entidad) {
      where.entidad = query.entidad;
    }
    if (query.usuarioId) {
      where.usuarioId = query.usuarioId;
    }
    if (query.accion) {
      where.accion = query.accion;
    }
    if (query.desde || query.hasta) {
      where.fechaHora = {};
      if (query.desde) {
        where.fechaHora.gte = new Date(`${query.desde}T00:00:00-05:00`);
      }
      if (query.hasta) {
        where.fechaHora.lte = new Date(`${query.hasta}T23:59:59.999-05:00`);
      }
    }
    if (query.busqueda) {
      where.OR = [
        { entidad: { contains: query.busqueda, mode: 'insensitive' } },
        { entidadId: { contains: query.busqueda, mode: 'insensitive' } },
        { motivo: { contains: query.busqueda, mode: 'insensitive' } },
        { usuario: { nombre: { contains: query.busqueda, mode: 'insensitive' } } },
        { usuario: { username: { contains: query.busqueda, mode: 'insensitive' } } },
      ];
    }

    const skip = (query.page - 1) * query.limit;

    const [total, items] = await Promise.all([
      app.prisma.auditoria.count({ where }),
      app.prisma.auditoria.findMany({
        where,
        include: {
          usuario: {
            select: { id: true, username: true, nombre: true },
          },
        },
        orderBy: { fechaHora: 'desc' },
        skip,
        take: query.limit,
      }),
    ]);

    return {
      items,
      pagination: {
        total,
        page: query.page,
        limit: query.limit,
        totalPages: Math.max(1, Math.ceil(total / query.limit)),
      },
    };
  });
}

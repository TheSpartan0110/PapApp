import type { FastifyInstance } from 'fastify';
import { prisma } from '../../config/prisma.js';
import { authenticate } from '../../plugins/auth.js';

export async function auditoriaRoutes(app: FastifyInstance) {
  app.addHook('onRequest', authenticate);

  app.get('/', async (request) => {
    const query = request.query as {
      entidad?: string;
      usuarioId?: string;
      limit?: string;
    };
    const limit = Math.min(Number(query.limit) || 100, 500);
    const items = await prisma.auditoria.findMany({
      where: {
        ...(query.entidad ? { entidad: query.entidad } : {}),
        ...(query.usuarioId ? { usuarioId: Number(query.usuarioId) } : {}),
      },
      include: {
        usuario: { select: { id: true, username: true, nombre: true } },
      },
      orderBy: { id: 'desc' },
      take: limit,
    });
    return { items };
  });
}

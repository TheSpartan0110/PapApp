import type { FastifyInstance } from 'fastify';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { prisma } from '../../config/prisma.js';
import { authenticate } from '../../plugins/auth.js';
import { AppError } from '../../plugins/errorHandler.js';
import { registrarAuditoria } from '../auditoria/auditoria.service.js';

const createUserSchema = z.object({
  username: z.string().min(3).max(40),
  password: z.string().min(6),
  nombre: z.string().min(2).max(100),
});

const updateUserSchema = z.object({
  nombre: z.string().min(2).max(100).optional(),
  activo: z.boolean().optional(),
  password: z.string().min(6).optional(),
});

export async function usuariosRoutes(app: FastifyInstance) {
  app.addHook('onRequest', authenticate);

  app.get('/', async () => {
    const items = await prisma.usuario.findMany({
      select: {
        id: true,
        username: true,
        nombre: true,
        rol: true,
        activo: true,
        ultimoAcceso: true,
        createdAt: true,
      },
      orderBy: { id: 'asc' },
    });
    return { items };
  });

  app.post('/', async (request, reply) => {
    const body = createUserSchema.parse(request.body);
    const passwordHash = await bcrypt.hash(body.password, 10);

    const created = await prisma.$transaction(async (tx) => {
      const user = await tx.usuario.create({
        data: {
          username: body.username.trim().toLowerCase(),
          passwordHash,
          nombre: body.nombre.trim(),
          rol: 'ADMINISTRADOR',
        },
        select: { id: true, username: true, nombre: true, rol: true, activo: true },
      });
      await registrarAuditoria(tx, {
        usuarioId: request.user.id,
        entidad: 'Usuario',
        entidadId: user.id,
        accion: 'CREAR',
        valorNuevo: user,
        ipOrigen: request.ip,
      });
      return user;
    });

    return reply.status(201).send({ item: created });
  });

  app.patch('/:id', async (request) => {
    const { id } = request.params as { id: string };
    const userId = Number(id);
    const body = updateUserSchema.parse(request.body);

    if (userId === request.user.id && body.activo === false) {
      throw new AppError('No puedes desactivar tu propio usuario activo', 400, 'SELF_DEACTIVATE');
    }

    const updated = await prisma.$transaction(async (tx) => {
      const prev = await tx.usuario.findUniqueOrThrow({
        where: { id: userId },
        select: { id: true, username: true, nombre: true, activo: true },
      });
      const data: Record<string, unknown> = {};
      if (body.nombre !== undefined) data.nombre = body.nombre.trim();
      if (body.activo !== undefined) data.activo = body.activo;
      if (body.password !== undefined) data.passwordHash = await bcrypt.hash(body.password, 10);

      const user = await tx.usuario.update({
        where: { id: userId },
        data,
        select: { id: true, username: true, nombre: true, rol: true, activo: true },
      });
      await registrarAuditoria(tx, {
        usuarioId: request.user.id,
        entidad: 'Usuario',
        entidadId: userId,
        accion: 'ACTUALIZAR',
        valorAnterior: prev,
        valorNuevo: user,
        ipOrigen: request.ip,
      });
      return user;
    });

    return { item: updated };
  });
}

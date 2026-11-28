import type { FastifyInstance } from 'fastify';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { prisma } from '../../config/prisma.js';
import { authenticate } from '../../plugins/auth.js';
import { AppError } from '../../plugins/errorHandler.js';
import { registrarAuditoria } from '../auditoria/auditoria.service.js';

const loginSchema = z.object({
  username: z.string().min(1),
  password: z.string().min(1),
});

export async function authRoutes(app: FastifyInstance) {
  app.post(
    '/login',
    {
      config: {
        rateLimit: { max: 20, timeWindow: '1 minute' },
      },
    },
    async (request, reply) => {
      const { username, password } = loginSchema.parse(request.body);
      const user = await prisma.usuario.findUnique({ where: { username } });
      if (!user || !user.activo) {
        throw new AppError('Credenciales inválidas o usuario inactivo', 401, 'INVALID_CREDENTIALS');
      }
      const valid = await bcrypt.compare(password, user.passwordHash);
      if (!valid) {
        throw new AppError('Credenciales inválidas o usuario inactivo', 401, 'INVALID_CREDENTIALS');
      }

      await prisma.$transaction(async (tx) => {
        await tx.usuario.update({
          where: { id: user.id },
          data: { ultimoAcceso: new Date() },
        });
        await registrarAuditoria(tx, {
          usuarioId: user.id,
          entidad: 'Usuario',
          entidadId: user.id,
          accion: 'LOGIN',
          ipOrigen: request.ip,
        });
      });

      const token = app.jwt.sign({
        id: user.id,
        username: user.username,
        nombre: user.nombre,
        rol: user.rol,
      });

      return reply.send({
        token,
        user: {
          id: user.id,
          username: user.username,
          nombre: user.nombre,
          rol: user.rol,
        },
      });
    }
  );

  app.get('/me', { onRequest: [authenticate] }, async (request) => {
    return { user: request.user };
  });
}

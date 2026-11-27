import { AccionAuditoria } from '@prisma/client';
import bcrypt from 'bcryptjs';
import { FastifyInstance } from 'fastify';
import { registrarAuditoria } from '../auditoria/auditoria.service.js';
import { AppError, UnauthorizedError } from '../../utils/errors.js';
import { cambiarPasswordSchema, loginSchema } from './auth.schemas.js';

export async function authRoutes(app: FastifyInstance): Promise<void> {
  app.post(
    '/api/auth/login',
    {
      config: {
        rateLimit: {
          max: 10,
          timeWindow: '1 minute',
        },
      },
    },
    async (request) => {
      const body = loginSchema.parse(request.body);
      const usernameNorm = body.username.toLowerCase();

      const usuario = await app.prisma.usuario.findUnique({
        where: { username: usernameNorm },
      });

      if (!usuario) {
        await registrarAuditoria(app.prisma, {
          entidad: 'Usuario',
          entidadId: usernameNorm,
          accion: AccionAuditoria.LOGIN_FALLIDO,
          motivo: 'Usuario inexistente',
          ipOrigen: request.ip,
        });
        throw new UnauthorizedError('Usuario o contraseña incorrectos.');
      }

      if (!usuario.activo) {
        await registrarAuditoria(app.prisma, {
          usuarioId: usuario.id,
          entidad: 'Usuario',
          entidadId: usuario.id,
          accion: AccionAuditoria.LOGIN_FALLIDO,
          motivo: 'Intento de acceso con usuario inactivo',
          ipOrigen: request.ip,
        });
        throw new UnauthorizedError('Esta cuenta de usuario se encuentra inactiva.');
      }

      const passwordValido = await bcrypt.compare(body.password, usuario.passwordHash);
      if (!passwordValido) {
        await registrarAuditoria(app.prisma, {
          usuarioId: usuario.id,
          entidad: 'Usuario',
          entidadId: usuario.id,
          accion: AccionAuditoria.LOGIN_FALLIDO,
          motivo: 'Contraseña incorrecta',
          ipOrigen: request.ip,
        });
        throw new UnauthorizedError('Usuario o contraseña incorrectos.');
      }

      const ahora = new Date();
      await app.prisma.$transaction(async (tx) => {
        await tx.usuario.update({
          where: { id: usuario.id },
          data: { ultimoAcceso: ahora },
        });

        await registrarAuditoria(tx, {
          usuarioId: usuario.id,
          entidad: 'Usuario',
          entidadId: usuario.id,
          accion: AccionAuditoria.LOGIN,
          motivo: 'Inicio de sesión exitoso',
          ipOrigen: request.ip,
        });
      });

      const token = app.jwt.sign({
        sub: usuario.id,
        username: usuario.username,
        nombre: usuario.nombre,
        rol: usuario.rol,
      });

      return {
        token,
        usuario: {
          id: usuario.id,
          username: usuario.username,
          nombre: usuario.nombre,
          rol: usuario.rol,
          ultimoAcceso: ahora,
        },
      };
    },
  );

  app.get('/api/auth/me', { onRequest: [app.authenticate] }, async (request) => {
    const usuario = await app.prisma.usuario.findUniqueOrThrow({
      where: { id: request.user.sub },
      select: {
        id: true,
        username: true,
        nombre: true,
        rol: true,
        activo: true,
        ultimoAcceso: true,
      },
    });
    return { usuario };
  });

  app.post('/api/auth/change-password', { onRequest: [app.authenticate] }, async (request) => {
    const body = cambiarPasswordSchema.parse(request.body);
    const usuario = await app.prisma.usuario.findUniqueOrThrow({
      where: { id: request.user.sub },
    });

    const coincideActual = await bcrypt.compare(body.currentPassword, usuario.passwordHash);
    if (!coincideActual) {
      throw new AppError('La contraseña actual ingresada no es correcta.', 400, 'INVALID_CURRENT_PASSWORD');
    }

    const nuevoHash = await bcrypt.hash(body.newPassword, 10);

    await app.prisma.$transaction(async (tx) => {
      await tx.usuario.update({
        where: { id: usuario.id },
        data: { passwordHash: nuevoHash },
      });

      await registrarAuditoria(tx, {
        usuarioId: usuario.id,
        entidad: 'Usuario',
        entidadId: usuario.id,
        accion: AccionAuditoria.CAMBIAR_PASSWORD,
        motivo: 'Cambio de contraseña propio por el usuario',
        ipOrigen: request.ip,
      });
    });

    return { ok: true, message: 'Contraseña actualizada correctamente.' };
  });
}

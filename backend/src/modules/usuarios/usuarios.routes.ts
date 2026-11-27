import { AccionAuditoria, RolUsuario } from '@prisma/client';
import bcrypt from 'bcryptjs';
import { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { AppError, NotFoundError } from '../../utils/errors.js';
import { registrarAuditoria } from '../auditoria/auditoria.service.js';
import {
  actualizarUsuarioSchema,
  cambiarEstadoUsuarioSchema,
  crearUsuarioSchema,
  resetPasswordUsuarioSchema,
} from './usuarios.schemas.js';

const idParamSchema = z.object({ id: z.string().uuid() });

const CAMPOS_PUBLICOS_USUARIO = {
  id: true,
  username: true,
  nombre: true,
  rol: true,
  activo: true,
  ultimoAcceso: true,
  createdAt: true,
  updatedAt: true,
} as const;

export async function usuariosRoutes(app: FastifyInstance): Promise<void> {
  app.addHook('onRequest', app.authenticate);

  app.get('/api/usuarios', async () => {
    const usuarios = await app.prisma.usuario.findMany({
      select: CAMPOS_PUBLICOS_USUARIO,
      orderBy: [{ activo: 'desc' }, { nombre: 'asc' }],
    });
    return { items: usuarios };
  });

  app.post('/api/usuarios', async (request, reply) => {
    const body = crearUsuarioSchema.parse(request.body);
    const passwordHash = await bcrypt.hash(body.password, 10);

    const creado = await app.prisma.$transaction(async (tx) => {
      const nuevo = await tx.usuario.create({
        data: {
          username: body.username,
          nombre: body.nombre,
          passwordHash,
          rol: RolUsuario.ADMINISTRADOR,
          activo: true,
        },
        select: CAMPOS_PUBLICOS_USUARIO,
      });

      await registrarAuditoria(tx, {
        usuarioId: request.user.sub,
        entidad: 'Usuario',
        entidadId: nuevo.id,
        accion: AccionAuditoria.CREAR,
        valorNuevo: nuevo,
        motivo: 'Creación de cuenta nominativa',
        ipOrigen: request.ip,
      });

      return nuevo;
    });

    return reply.status(201).send({ usuario: creado });
  });

  app.put('/api/usuarios/:id', async (request) => {
    const { id } = idParamSchema.parse(request.params);
    const body = actualizarUsuarioSchema.parse(request.body);

    const anterior = await app.prisma.usuario.findUnique({
      where: { id },
      select: CAMPOS_PUBLICOS_USUARIO,
    });
    if (!anterior) {
      throw new NotFoundError('Usuario no encontrado.');
    }

    const actualizado = await app.prisma.$transaction(async (tx) => {
      const nuevo = await tx.usuario.update({
        where: { id },
        data: {
          nombre: body.nombre,
          username: body.username,
        },
        select: CAMPOS_PUBLICOS_USUARIO,
      });

      await registrarAuditoria(tx, {
        usuarioId: request.user.sub,
        entidad: 'Usuario',
        entidadId: id,
        accion: AccionAuditoria.ACTUALIZAR,
        valorAnterior: anterior,
        valorNuevo: nuevo,
        motivo: 'Actualización de datos de usuario',
        ipOrigen: request.ip,
      });

      return nuevo;
    });

    return { usuario: actualizado };
  });

  app.patch('/api/usuarios/:id/estado', async (request) => {
    const { id } = idParamSchema.parse(request.params);
    const body = cambiarEstadoUsuarioSchema.parse(request.body);

    if (!body.activo && id === request.user.sub) {
      throw new AppError('No puede desactivar su propia sesión activa.', 422, 'SELF_DEACTIVATION_FORBIDDEN');
    }

    const anterior = await app.prisma.usuario.findUnique({
      where: { id },
      select: CAMPOS_PUBLICOS_USUARIO,
    });
    if (!anterior) {
      throw new NotFoundError('Usuario no encontrado.');
    }

    if (!body.activo && anterior.activo) {
      const totalActivos = await app.prisma.usuario.count({ where: { activo: true } });
      if (totalActivos <= 1) {
        throw new AppError(
          'Debe permanecer al menos un usuario activo en el sistema.',
          422,
          'LAST_ACTIVE_USER',
        );
      }
    }

    const actualizado = await app.prisma.$transaction(async (tx) => {
      const nuevo = await tx.usuario.update({
        where: { id },
        data: { activo: body.activo },
        select: CAMPOS_PUBLICOS_USUARIO,
      });

      await registrarAuditoria(tx, {
        usuarioId: request.user.sub,
        entidad: 'Usuario',
        entidadId: id,
        accion: AccionAuditoria.CAMBIAR_ESTADO,
        valorAnterior: anterior,
        valorNuevo: nuevo,
        motivo: body.motivo,
        ipOrigen: request.ip,
      });

      return nuevo;
    });

    return { usuario: actualizado };
  });

  app.post('/api/usuarios/:id/reset-password', async (request) => {
    const { id } = idParamSchema.parse(request.params);
    const body = resetPasswordUsuarioSchema.parse(request.body);

    const existente = await app.prisma.usuario.findUnique({
      where: { id },
      select: CAMPOS_PUBLICOS_USUARIO,
    });
    if (!existente) {
      throw new NotFoundError('Usuario no encontrado.');
    }

    const passwordHash = await bcrypt.hash(body.newPassword, 10);

    await app.prisma.$transaction(async (tx) => {
      await tx.usuario.update({
        where: { id },
        data: { passwordHash },
      });

      await registrarAuditoria(tx, {
        usuarioId: request.user.sub,
        entidad: 'Usuario',
        entidadId: id,
        accion: AccionAuditoria.CAMBIAR_PASSWORD,
        motivo: body.motivo || `Restablecimiento administrativo de contraseña para ${existente.username}`,
        ipOrigen: request.ip,
      });
    });

    return { ok: true, message: 'Contraseña restablecida correctamente.' };
  });
}

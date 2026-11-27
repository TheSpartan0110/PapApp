import fastifyJwt from '@fastify/jwt';
import { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { RolUsuario } from '@prisma/client';
import { env } from '../config/env.js';
import { UnauthorizedError } from '../utils/errors.js';

export interface AuthUserPayload {
  sub: string;
  username: string;
  nombre: string;
  rol: RolUsuario;
}

declare module '@fastify/jwt' {
  interface FastifyJWT {
    payload: AuthUserPayload;
    user: AuthUserPayload;
  }
}

declare module 'fastify' {
  interface FastifyInstance {
    authenticate: (request: FastifyRequest, reply: FastifyReply) => Promise<void>;
  }
}

export async function registerAuthPlugin(app: FastifyInstance): Promise<void> {
  await app.register(fastifyJwt, {
    secret: env.JWT_SECRET,
    sign: {
      expiresIn: env.JWT_EXPIRES_IN,
    },
  });

  app.decorate('authenticate', async (request: FastifyRequest, _reply: FastifyReply) => {
    try {
      await request.jwtVerify();
    } catch {
      throw new UnauthorizedError('Sesión inválida o expirada. Inicie sesión nuevamente.');
    }

    // Spec §5.2: Rechazar inmediatamente cualquier petición si el usuario fue inactivado
    const usuarioActual = await app.prisma.usuario.findUnique({
      where: { id: request.user.sub },
      select: { id: true, username: true, nombre: true, rol: true, activo: true },
    });

    if (!usuarioActual || !usuarioActual.activo) {
      throw new UnauthorizedError('Su cuenta de usuario se encuentra inactiva o revocada.');
    }

    request.user = {
      sub: usuarioActual.id,
      username: usuarioActual.username,
      nombre: usuarioActual.nombre,
      rol: usuarioActual.rol,
    };
  });
}

import type { FastifyReply, FastifyRequest } from 'fastify';
import { prisma } from '../config/prisma.js';

export interface JwtUserPayload {
  id: number;
  username: string;
  nombre: string;
  rol: 'ADMINISTRADOR';
}

declare module '@fastify/jwt' {
  interface FastifyJWT {
    payload: JwtUserPayload;
    user: JwtUserPayload;
  }
}

export async function authenticate(request: FastifyRequest, reply: FastifyReply) {
  try {
    await request.jwtVerify();
    const user = await prisma.usuario.findUnique({
      where: { id: request.user.id },
      select: { id: true, activo: true, username: true, nombre: true, rol: true },
    });
    if (!user || !user.activo) {
      return reply.status(401).send({
        error: 'UNAUTHORIZED',
        message: 'Usuario inactivo o inexistente. Sesión invalidada.',
      });
    }
    request.user = {
      id: user.id,
      username: user.username,
      nombre: user.nombre,
      rol: user.rol,
    };
  } catch {
    return reply.status(401).send({
      error: 'UNAUTHORIZED',
      message: 'Token inválido o expirado',
    });
  }
}

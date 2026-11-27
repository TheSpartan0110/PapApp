import fastifyCors from '@fastify/cors';
import fastifyRateLimit from '@fastify/rate-limit';
import { PrismaClient } from '@prisma/client';
import Fastify, { FastifyInstance } from 'fastify';
import { env } from './config/env.js';
import { prisma as defaultPrisma } from './config/prisma.js';
import { auditoriaRoutes } from './modules/auditoria/auditoria.routes.js';
import { authRoutes } from './modules/auth/auth.routes.js';
import { backupsRoutes } from './modules/backups/backups.routes.js';
import { cajaRoutes } from './modules/caja/caja.routes.js';
import { carteraRoutes } from './modules/cartera/cartera.routes.js';
import { clientesRoutes } from './modules/clientes/clientes.routes.js';
import { comprasRoutes } from './modules/compras/compras.routes.js';
import { configuracionRoutes } from './modules/configuracion/configuracion.routes.js';
import { inventarioRoutes } from './modules/inventario/inventario.routes.js';
import { prestamosRoutes } from './modules/prestamos/prestamos.routes.js';
import { productosRoutes } from './modules/productos/productos.routes.js';
import { proveedoresRoutes } from './modules/proveedores/proveedores.routes.js';
import { usuariosRoutes } from './modules/usuarios/usuarios.routes.js';
import { ventasRoutes } from './modules/ventas/ventas.routes.js';
import { registerAuthPlugin } from './plugins/auth.js';
import { registerErrorHandler } from './plugins/error-handler.js';

declare module 'fastify' {
  interface FastifyInstance {
    prisma: PrismaClient;
  }
}

export interface BuildAppOptions {
  prismaClient?: PrismaClient;
  logger?: boolean;
}

export async function buildApp(options: BuildAppOptions = {}): Promise<FastifyInstance> {
  const app = Fastify({
    logger: options.logger ?? env.NODE_ENV !== 'test',
    trustProxy: true,
  });

  const db = options.prismaClient ?? defaultPrisma;
  app.decorate('prisma', db);

  await app.register(fastifyCors, {
    origin: true,
    credentials: true,
  });

  await app.register(fastifyRateLimit, {
    global: false,
  });

  registerErrorHandler(app);
  await registerAuthPlugin(app);

  // Endpoint público de salud y verificación de zona horaria offline
  app.get('/api/health', async () => {
    let dbOk = false;
    try {
      await app.prisma.$queryRaw`SELECT 1`;
      dbOk = true;
    } catch {
      dbOk = false;
    }

    return {
      status: dbOk ? 'ok' : 'degraded',
      app: 'PapApp API',
      version: '1.4.0',
      fase: 4,
      timezone: env.TZ,
      localTime: new Intl.DateTimeFormat('sv-SE', {
        timeZone: env.TZ,
        dateStyle: 'short',
        timeStyle: 'medium',
      }).format(new Date()),
      database: dbOk ? 'connected' : 'disconnected',
    };
  });

  await app.register(authRoutes);
  await app.register(configuracionRoutes);
  await app.register(usuariosRoutes);
  await app.register(productosRoutes);
  await app.register(clientesRoutes);
  await app.register(proveedoresRoutes);
  await app.register(cajaRoutes);
  await app.register(inventarioRoutes);
  await app.register(comprasRoutes);
  await app.register(ventasRoutes);
  await app.register(carteraRoutes);
  await app.register(prestamosRoutes);
  await app.register(auditoriaRoutes);
  await app.register(backupsRoutes);

  return app;
}

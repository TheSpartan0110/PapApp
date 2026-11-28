import Fastify from 'fastify';
import cors from '@fastify/cors';
import jwt from '@fastify/jwt';
import multipart from '@fastify/multipart';
import rateLimit from '@fastify/rate-limit';
import { env } from './config/env.js';
import { prisma } from './config/prisma.js';
import { errorHandler } from './plugins/errorHandler.js';
import { authRoutes } from './modules/auth/auth.routes.js';
import { usuariosRoutes } from './modules/usuarios/usuarios.routes.js';
import { auditoriaRoutes } from './modules/auditoria/auditoria.routes.js';
import { configuracionRoutes } from './modules/configuracion/configuracion.routes.js';
import { tercerosRoutes } from './modules/terceros/terceros.routes.js';
import { productosRoutes } from './modules/productos/productos.routes.js';
import { inicializacionRoutes } from './modules/inicializacion/inicializacion.routes.js';
import { backupsRoutes } from './modules/backups/backups.routes.js';
import { viajesRoutes } from './modules/viajes/viajes.routes.js';
import { comprasRoutes } from './modules/compras/compras.routes.js';
import { inventarioRoutes } from './modules/inventario/inventario.routes.js';
import { ventasRoutes } from './modules/ventas/ventas.routes.js';
import { tesoreriaRoutes } from './modules/tesoreria/tesoreria.routes.js';
import { crucesRoutes } from './modules/cruces/cruces.routes.js';
import { prestamosRoutes } from './modules/prestamos/prestamos.routes.js';
import { cajaRoutes } from './modules/caja/caja.routes.js';
import { balanceRoutes } from './modules/balance/balance.routes.js';
import { reportesRoutes } from './modules/reportes/reportes.routes.js';
import { pdfRoutes } from './modules/pdf/pdf.routes.js';
import { iniciarCronBackups } from './modules/backups/backups.service.js';

export async function buildApp() {
  const app = Fastify({ logger: env.NODE_ENV === 'development' });

  await app.register(cors, { origin: true, credentials: true });
  await app.register(rateLimit, { global: false });
  await app.register(multipart, { limits: { fileSize: 12 * 1024 * 1024 } });
  await app.register(jwt, {
    secret: env.JWT_SECRET,
    sign: { expiresIn: env.JWT_EXPIRES_IN },
  });

  app.setErrorHandler(errorHandler);

  app.get('/api/health', async () => {
    await prisma.$queryRaw`SELECT 1`;
    return { status: 'ok', version: '2.1.0', tz: process.env.TZ ?? 'America/Bogota' };
  });

  await app.register(authRoutes, { prefix: '/api/auth' });
  await app.register(usuariosRoutes, { prefix: '/api/usuarios' });
  await app.register(auditoriaRoutes, { prefix: '/api/auditoria' });
  await app.register(configuracionRoutes, { prefix: '/api/configuracion' });
  await app.register(tercerosRoutes, { prefix: '/api/terceros' });
  await app.register(productosRoutes, { prefix: '/api/productos' });
  await app.register(inicializacionRoutes, { prefix: '/api/inicializacion' });
  await app.register(backupsRoutes, { prefix: '/api/backups' });
  await app.register(viajesRoutes, { prefix: '/api/viajes' });
  await app.register(comprasRoutes, { prefix: '/api/compras' });
  await app.register(inventarioRoutes, { prefix: '/api/inventario' });
  await app.register(ventasRoutes, { prefix: '/api/ventas' });
  await app.register(tesoreriaRoutes, { prefix: '/api/tesoreria' });
  await app.register(crucesRoutes, { prefix: '/api/cruces' });
  await app.register(prestamosRoutes, { prefix: '/api/prestamos' });
  await app.register(cajaRoutes, { prefix: '/api/caja' });
  await app.register(balanceRoutes, { prefix: '/api/balance' });
  await app.register(reportesRoutes, { prefix: '/api/reportes' });
  await app.register(pdfRoutes, { prefix: '/api/pdf' });

  return app;
}

const isMain = process.argv[1] && import.meta.url.endsWith(process.argv[1].replace(/\\/g, '/'));
if (isMain || process.env.NODE_ENV === 'production') {
  buildApp()
    .then(async (app) => {
      iniciarCronBackups();
      await app.listen({ host: env.HOST, port: env.PORT });
      console.log(`[PapApp v2.1 Backend] Escuchando en http://${env.HOST}:${env.PORT}`);
    })
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}

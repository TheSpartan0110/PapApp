import { buildApp } from './app.js';
import { env } from './config/env.js';
import { prisma } from './config/prisma.js';
import { iniciarSchedulerBackups } from './modules/backups/backups.service.js';

async function start() {
  const app = await buildApp();

  await iniciarSchedulerBackups(app);

  const shutdown = async (signal: string) => {
    app.log.info(`[Server] Señal ${signal} recibida, cerrando servidor...`);
    await app.close();
    await prisma.$disconnect();
    process.exit(0);
  };

  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));

  try {
    await app.listen({ host: env.HOST, port: env.PORT });
    app.log.info(`[Server] PapApp API v1.3 escuchando en http://${env.HOST}:${env.PORT} (TZ=${env.TZ})`);
  } catch (err) {
    app.log.error(err);
    await prisma.$disconnect();
    process.exit(1);
  }
}

void start();

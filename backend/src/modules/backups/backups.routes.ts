import fs from 'node:fs';
import path from 'node:path';
import type { FastifyInstance } from 'fastify';
import { authenticate } from '../../plugins/auth.js';
import { AppError } from '../../plugins/errorHandler.js';
import { env } from '../../config/env.js';
import { generarBackup, listarBackups } from './backups.service.js';

export async function backupsRoutes(app: FastifyInstance) {
  app.addHook('onRequest', authenticate);

  app.get('/', async () => {
    return { items: listarBackups() };
  });

  app.post('/generar', async (_request, reply) => {
    const fileName = await generarBackup('manual');
    return reply.status(201).send({ fileName });
  });

  app.get('/descargar/:nombre', async (request, reply) => {
    const { nombre } = request.params as { nombre: string };
    const safeName = path.basename(nombre);
    const fullPath = path.join(env.BACKUP_DIR, safeName);
    if (!fs.existsSync(fullPath)) {
      throw new AppError('Archivo de respaldo no encontrado', 404, 'BACKUP_NOT_FOUND');
    }
    reply.header('Content-Type', 'application/gzip');
    reply.header('Content-Disposition', `attachment; filename="${safeName}"`);
    return reply.send(fs.createReadStream(fullPath));
  });
}

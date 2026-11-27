import { AccionAuditoria } from '@prisma/client';
import { FastifyInstance } from 'fastify';
import fs from 'node:fs';
import { z } from 'zod';
import { env } from '../../config/env.js';
import { registrarAuditoria } from '../auditoria/auditoria.service.js';
import { obtenerOCrearConfiguracion } from '../configuracion/configuracion.service.js';
import {
  aplicarRetencionBackups,
  ejecutarPgDump,
  listarArchivosBackup,
  resolverRutaSeguraBackup,
} from './backups.service.js';

const paramFilenameSchema = z.object({
  filename: z.string().min(5).max(160),
});

export async function backupsRoutes(app: FastifyInstance): Promise<void> {
  app.addHook('onRequest', app.authenticate);

  app.get('/api/backups', async () => {
    const [archivos, config] = await Promise.all([
      listarArchivosBackup(),
      obtenerOCrearConfiguracion(app.prisma),
    ]);

    return {
      directorio: env.BACKUP_DIR,
      automaticoActivo: config.backupAutomaticoActivo,
      horaAutomatica: config.horaBackupAutomatico,
      diasRetencion: config.diasRetencionBackups,
      items: archivos,
    };
  });

  app.post('/api/backups', async (request, reply) => {
    const config = await obtenerOCrearConfiguracion(app.prisma);
    const archivo = await ejecutarPgDump('manual');
    const eliminados = await aplicarRetencionBackups(config.diasRetencionBackups);

    await registrarAuditoria(app.prisma, {
      usuarioId: request.user.sub,
      entidad: 'Backup',
      entidadId: archivo.filename,
      accion: AccionAuditoria.BACKUP,
      valorNuevo: { ...archivo, eliminadosPorRetencion: eliminados },
      motivo: 'Generación manual de copia de seguridad desde la interfaz',
      ipOrigen: request.ip,
    });

    return reply.status(201).send({
      backup: archivo,
      eliminadosPorRetencion: eliminados,
    });
  });

  app.get('/api/backups/:filename/download', async (request, reply) => {
    const { filename } = paramFilenameSchema.parse(request.params);
    const fullPath = resolverRutaSeguraBackup(filename);

    reply.header('Content-Type', filename.endsWith('.gz') ? 'application/gzip' : 'application/sql');
    reply.header('Content-Disposition', `attachment; filename="${filename}"`);

    return reply.send(fs.createReadStream(fullPath));
  });
}

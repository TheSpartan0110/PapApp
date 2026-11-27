import { AccionAuditoria, Configuracion } from '@prisma/client';
import { FastifyInstance } from 'fastify';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { pipeline } from 'node:stream/promises';
import zlib from 'node:zlib';
import cron, { ScheduledTask } from 'node-cron';
import { env } from '../../config/env.js';
import { AppError, NotFoundError } from '../../utils/errors.js';
import { registrarAuditoria } from '../auditoria/auditoria.service.js';
import { obtenerOCrearConfiguracion } from '../configuracion/configuracion.service.js';

export interface ArchivoBackupInfo {
  filename: string;
  sizeBytes: number;
  createdAt: string;
}

let tareaProgramadaActual: ScheduledTask | null = null;

function asegurarDirectorioBackups(): string {
  const dir = path.resolve(env.BACKUP_DIR);
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function construirTimestampBogota(): string {
  const ahora = new Date();
  const partes = new Intl.DateTimeFormat('sv-SE', {
    timeZone: env.TZ,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  })
    .formatToParts(ahora)
    .reduce<Record<string, string>>((acc, p) => {
      acc[p.type] = p.value;
      return acc;
    }, {});

  return `${partes.year}${partes.month}${partes.day}_${partes.hour}${partes.minute}${partes.second}`;
}

function parsearConexionPostgres(databaseUrl: string) {
  const parsed = new URL(databaseUrl);
  return {
    host: parsed.hostname || 'localhost',
    port: parsed.port || '5432',
    user: decodeURIComponent(parsed.username || 'postgres'),
    password: decodeURIComponent(parsed.password || ''),
    database: parsed.pathname.replace(/^\//, '') || 'papapp_db',
  };
}

export async function listarArchivosBackup(): Promise<ArchivoBackupInfo[]> {
  const dir = asegurarDirectorioBackups();
  const entries = await fsp.readdir(dir, { withFileTypes: true });
  const archivos: ArchivoBackupInfo[] = [];

  for (const entry of entries) {
    if (!entry.isFile()) continue;
    if (!entry.name.endsWith('.sql.gz') && !entry.name.endsWith('.sql')) continue;

    const fullPath = path.join(dir, entry.name);
    const stat = await fsp.stat(fullPath);
    archivos.push({
      filename: entry.name,
      sizeBytes: stat.size,
      createdAt: stat.mtime.toISOString(),
    });
  }

  return archivos.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export function resolverRutaSeguraBackup(filename: string): string {
  const limpio = path.basename(filename);
  if (
    limpio !== filename ||
    (!limpio.endsWith('.sql.gz') && !limpio.endsWith('.sql')) ||
    limpio.includes('..')
  ) {
    throw new AppError('Nombre de archivo de respaldo inválido.', 400, 'INVALID_BACKUP_FILENAME');
  }

  const fullPath = path.join(asegurarDirectorioBackups(), limpio);
  if (!fs.existsSync(fullPath)) {
    throw new NotFoundError('El archivo de respaldo solicitado no existe.');
  }
  return fullPath;
}

export async function aplicarRetencionBackups(diasRetencion: number): Promise<number> {
  const dir = asegurarDirectorioBackups();
  const archivos = await listarArchivosBackup();
  const limiteMs = Date.now() - diasRetencion * 24 * 60 * 60 * 1000;
  let eliminados = 0;

  // Conserva siempre al menos el respaldo más reciente aunque supere la antigüedad
  for (let i = 1; i < archivos.length; i++) {
    const item = archivos[i];
    if (new Date(item.createdAt).getTime() < limiteMs) {
      await fsp.unlink(path.join(dir, item.filename)).catch(() => undefined);
      eliminados++;
    }
  }
  return eliminados;
}

export async function ejecutarPgDump(etiqueta: 'manual' | 'auto' = 'manual'): Promise<ArchivoBackupInfo> {
  const dir = asegurarDirectorioBackups();
  const filename = `papapp_${etiqueta}_${construirTimestampBogota()}.sql.gz`;
  const tempPath = path.join(dir, `${filename}.tmp`);
  const finalPath = path.join(dir, filename);

  const dbConf = parsearConexionPostgres(env.DATABASE_URL);

  await new Promise<void>((resolve, reject) => {
    const child = spawn(
      'pg_dump',
      [
        '--no-owner',
        '--no-privileges',
        '--clean',
        '--if-exists',
        '-h',
        dbConf.host,
        '-p',
        dbConf.port,
        '-U',
        dbConf.user,
        '-d',
        dbConf.database,
      ],
      {
        env: {
          ...process.env,
          PGPASSWORD: dbConf.password,
        },
        stdio: ['ignore', 'pipe', 'pipe'],
      },
    );

    let stderrMsg = '';
    child.stderr.on('data', (chunk: Buffer) => {
      stderrMsg += chunk.toString('utf8');
    });

    child.on('error', (err: NodeJS.ErrnoException) => {
      if (err.code === 'ENOENT') {
        reject(
          new AppError(
            'La herramienta pg_dump no está instalada en este entorno. Ejecute el sistema mediante Docker Compose o instale postgresql-client.',
            500,
            'PG_DUMP_NOT_FOUND',
          ),
        );
      } else {
        reject(err);
      }
    });

    const gzip = zlib.createGzip({ level: zlib.constants.Z_BEST_SPEED });
    const outStream = fs.createWriteStream(tempPath);

    const pipePromise = pipeline(child.stdout, gzip, outStream);

    child.on('close', async (code) => {
      try {
        await pipePromise;
        if (code !== 0) {
          await fsp.unlink(tempPath).catch(() => undefined);
          reject(
            new AppError(
              `Error ejecutando pg_dump (código ${code}): ${stderrMsg.trim() || 'Error desconocido'}`,
              500,
              'PG_DUMP_FAILED',
            ),
          );
          return;
        }
        await fsp.rename(tempPath, finalPath);
        resolve();
      } catch (err) {
        await fsp.unlink(tempPath).catch(() => undefined);
        reject(err);
      }
    });
  });

  const stat = await fsp.stat(finalPath);
  return {
    filename,
    sizeBytes: stat.size,
    createdAt: stat.mtime.toISOString(),
  };
}

export function reprogramarTareaBackup(app: FastifyInstance, config: Configuracion): void {
  if (tareaProgramadaActual) {
    tareaProgramadaActual.stop();
    tareaProgramadaActual = null;
  }

  if (!config.backupAutomaticoActivo) {
    app.log.info('[Backups] Respaldo automático diario desactivado por configuración.');
    return;
  }

  const [horaStr = '20', minutoStr = '00'] = config.horaBackupAutomatico.split(':');
  const expresionCron = `${Number(minutoStr)} ${Number(horaStr)} * * *`;

  if (!cron.validate(expresionCron)) {
    app.log.warn(`[Backups] Expresión cron inválida (${expresionCron}), usando respaldo 20:00.`);
    return;
  }

  tareaProgramadaActual = cron.schedule(
    expresionCron,
    async () => {
      try {
        const cfgActual = await obtenerOCrearConfiguracion(app.prisma);
        const creado = await ejecutarPgDump('auto');
        const eliminados = await aplicarRetencionBackups(cfgActual.diasRetencionBackups);

        await registrarAuditoria(app.prisma, {
          entidad: 'Backup',
          entidadId: creado.filename,
          accion: AccionAuditoria.BACKUP,
          valorNuevo: { ...creado, eliminadosPorRetencion: eliminados },
          motivo: 'Respaldo automático programado diario',
        });

        app.log.info(`[Backups] Respaldo automático generado: ${creado.filename}`);
      } catch (error) {
        app.log.error({ err: error }, '[Backups] Falló el respaldo automático programado');
      }
    },
    { timezone: env.TZ },
  );

  app.log.info(`[Backups] Respaldo automático programado todos los días a las ${config.horaBackupAutomatico} (${env.TZ}).`);
}

export async function iniciarSchedulerBackups(app: FastifyInstance): Promise<void> {
  if (env.NODE_ENV === 'test') return;
  try {
    const config = await obtenerOCrearConfiguracion(app.prisma);
    reprogramarTareaBackup(app, config);
  } catch (error) {
    app.log.warn({ err: error }, '[Backups] No fue posible inicializar el programador de respaldos al arranque');
  }
}

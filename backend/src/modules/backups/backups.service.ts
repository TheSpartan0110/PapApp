import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import cron from 'node-cron';
import { env } from '../../config/env.js';

const execFileAsync = promisify(execFile);

export function ensureBackupDir() {
  if (!fs.existsSync(env.BACKUP_DIR)) {
    fs.mkdirSync(env.BACKUP_DIR, { recursive: true });
  }
}

export async function generarBackup(tipo: 'auto' | 'manual'): Promise<string> {
  ensureBackupDir();
  const stamp = new Date()
    .toISOString()
    .replace(/[-:]/g, '')
    .replace('T', '_')
    .slice(0, 15);
  const fileName = `papapp_${tipo}_${stamp}.sql.gz`;
  const targetPath = path.join(env.BACKUP_DIR, fileName);

  const dbUrl = env.DATABASE_URL;
  const cmd = `pg_dump "${dbUrl}" | gzip > "${targetPath}"`;
  await execFileAsync('sh', ['-c', cmd]);
  limpiarBackupsAntiguos();
  return fileName;
}

export function limpiarBackupsAntiguos() {
  ensureBackupDir();
  const maxAgeMs = env.BACKUP_RETENTION_DAYS * 24 * 60 * 60 * 1000;
  const now = Date.now();
  for (const file of fs.readdirSync(env.BACKUP_DIR)) {
    if (!file.endsWith('.sql.gz') && !file.endsWith('.sql')) continue;
    const full = path.join(env.BACKUP_DIR, file);
    const stat = fs.statSync(full);
    if (now - stat.mtimeMs > maxAgeMs) {
      fs.unlinkSync(full);
    }
  }
}

export function listarBackups() {
  ensureBackupDir();
  return fs
    .readdirSync(env.BACKUP_DIR)
    .filter((f) => f.endsWith('.sql.gz') || f.endsWith('.sql'))
    .map((f) => {
      const stat = fs.statSync(path.join(env.BACKUP_DIR, f));
      return {
        nombre: f,
        tamanoBytes: stat.size,
        fecha: stat.mtime.toISOString(),
      };
    })
    .sort((a, b) => b.fecha.localeCompare(a.fecha));
}

export function iniciarCronBackups() {
  if (!cron.validate(env.BACKUP_CRON)) return;
  cron.schedule(env.BACKUP_CRON, async () => {
    try {
      await generarBackup('auto');
    } catch (err) {
      console.error('[PapApp Backup Cron Error]', err);
    }
  });
}

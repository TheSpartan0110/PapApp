import 'dotenv/config';
import { z } from 'zod';

const envSchema = z.object({
  TZ: z.string().default('America/Bogota'),
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  HOST: z.string().default('0.0.0.0'),
  PORT: z.coerce.number().default(4000),
  DATABASE_URL: z.string().min(1, 'DATABASE_URL es obligatorio'),
  JWT_SECRET: z.string().min(16, 'JWT_SECRET debe tener al menos 16 caracteres'),
  JWT_EXPIRES_IN: z.string().default('12h'),
  IA_CREDENTIAL_SECRET: z.string().default('papapp_ia_aes256_gcm_secret_32bytes!'),
  BACKUP_DIR: z.string().default('./backups'),
  BACKUP_CRON: z.string().default('0 20 * * *'),
  BACKUP_RETENTION_DAYS: z.coerce.number().int().min(1).default(30),
  SEED_NEGOCIO_NOMBRE: z.string().default('Comercializadora PapApp'),
  SEED_ADMIN_PASSWORD: z.string().default('admin123'),
  SEED_AUXILIAR_PASSWORD: z.string().default('auxiliar123'),
});

export const env = envSchema.parse(process.env);

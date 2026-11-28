import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { prisma } from '../../config/prisma.js';
import { authenticate } from '../../plugins/auth.js';
import { AppError } from '../../plugins/errorHandler.js';
import { decryptSecret, encryptSecret } from '../../utils/crypto.js';
import { registrarAuditoria } from '../auditoria/auditoria.service.js';

const updateConfigSchema = z.object({
  nombreNegocio: z.string().min(2).optional(),
  nit: z.string().nullable().optional(),
  telefono: z.string().nullable().optional(),
  direccion: z.string().nullable().optional(),
  encabezadoPdf: z.string().nullable().optional(),
  tarifaLavada50Kg: z.coerce.number().min(0).optional(),
  tarifaLavada65Kg: z.coerce.number().min(0).optional(),
  tarifaDescargueBulto: z.coerce.number().min(0).optional(),
  modoMilesDefecto: z.boolean().optional(),
  terceroSocioDefectoId: z.number().int().positive().nullable().optional(),
  iaActiva: z.boolean().optional(),
  iaProveedor: z.enum(['GEMINI', 'OPENAI']).optional(),
  iaModelo: z.string().min(2).optional(),
  iaApiKeyPlain: z.string().optional(),
  limpiarIaApiKey: z.boolean().optional(),
  diccionarioAliasCuaderno: z.record(z.string()).optional(),
  variedadDefectoCuadernoId: z.number().int().positive().nullable().optional(),
  pesoDefectoCuadernoKg: z.coerce.number().positive().optional(),
  backupRetencionDias: z.coerce.number().int().min(1).max(365).optional(),
});

export async function configuracionRoutes(app: FastifyInstance) {
  app.addHook('onRequest', authenticate);

  app.get('/', async () => {
    const cfg = await prisma.configuracion.findUniqueOrThrow({ where: { id: 1 } });
    const { iaApiKeyCifrada, ...rest } = cfg;
    return {
      configuracion: {
        ...rest,
        iaApiKeyConfigurada: Boolean(iaApiKeyCifrada),
      },
    };
  });

  app.patch('/', async (request) => {
    const body = updateConfigSchema.parse(request.body);
    const updated = await prisma.$transaction(async (tx) => {
      const prev = await tx.configuracion.findUniqueOrThrow({ where: { id: 1 } });
      const { iaApiKeyPlain, limpiarIaApiKey, ...directFields } = body;
      const data: Record<string, unknown> = { ...directFields };

      if (limpiarIaApiKey) {
        data.iaApiKeyCifrada = null;
      } else if (iaApiKeyPlain && iaApiKeyPlain.trim().length > 0) {
        data.iaApiKeyCifrada = encryptSecret(iaApiKeyPlain.trim());
      }

      const next = await tx.configuracion.update({
        where: { id: 1 },
        data,
      });

      await registrarAuditoria(tx, {
        usuarioId: request.user.id,
        entidad: 'Configuracion',
        entidadId: 1,
        accion: 'ACTUALIZAR',
        valorAnterior: { ...prev, iaApiKeyCifrada: prev.iaApiKeyCifrada ? '[REDACTED]' : null },
        valorNuevo: { ...next, iaApiKeyCifrada: next.iaApiKeyCifrada ? '[REDACTED]' : null },
        ipOrigen: request.ip,
      });

      const { iaApiKeyCifrada, ...rest } = next;
      return {
        ...rest,
        iaApiKeyConfigurada: Boolean(iaApiKeyCifrada),
      };
    });

    return { configuracion: updated };
  });

  app.post('/probar-ia', async (request) => {
    const body = z
      .object({
        iaProveedor: z.enum(['GEMINI', 'OPENAI']).optional(),
        iaModelo: z.string().optional(),
        iaApiKeyPlain: z.string().optional(),
      })
      .parse(request.body ?? {});

    const cfg = await prisma.configuracion.findUniqueOrThrow({ where: { id: 1 } });
    const proveedor = body.iaProveedor ?? cfg.iaProveedor;
    const modelo = body.iaModelo ?? cfg.iaModelo;
    const apiKey = body.iaApiKeyPlain?.trim()
      ? body.iaApiKeyPlain.trim()
      : cfg.iaApiKeyCifrada
      ? decryptSecret(cfg.iaApiKeyCifrada)
      : '';

    if (!apiKey) {
      throw new AppError('No hay API Key configurada para probar', 400, 'AI_KEY_MISSING');
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15000);
    try {
      if (proveedor === 'GEMINI') {
        const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
          modelo || 'gemini-2.5-flash'
        )}:generateContent?key=${encodeURIComponent(apiKey)}`;
        const res = await fetch(url, {
          method: 'POST',
          signal: controller.signal,
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{ parts: [{ text: 'Responde solo OK' }] }],
          }),
        });
        if (!res.ok) {
          throw new AppError(`Gemini rechazó la conexión (${res.status})`, 502, 'AI_TEST_FAILED');
        }
      } else {
        const res = await fetch('https://api.openai.com/v1/chat/completions', {
          method: 'POST',
          signal: controller.signal,
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${apiKey}`,
          },
          body: JSON.stringify({
            model: modelo || 'gpt-4o-mini',
            max_tokens: 5,
            messages: [{ role: 'user', content: 'Responde solo OK' }],
          }),
        });
        if (!res.ok) {
          throw new AppError(`OpenAI rechazó la conexión (${res.status})`, 502, 'AI_TEST_FAILED');
        }
      }
      return { ok: true, proveedor, modelo, message: 'Conexión exitosa con el proveedor IA.' };
    } catch (err) {
      if (err instanceof AppError) throw err;
      throw new AppError(
        `No se pudo conectar con ${proveedor} (verifique red local / Internet): ${(err as Error).message}`,
        502,
        'AI_NETWORK_ERROR'
      );
    } finally {
      clearTimeout(timeout);
    }
  });
}

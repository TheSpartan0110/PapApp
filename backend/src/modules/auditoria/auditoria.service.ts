import { AccionAuditoria, Prisma, PrismaClient } from '@prisma/client';

type DbClient = Prisma.TransactionClient | PrismaClient;

export interface RegistroAuditoriaInput {
  usuarioId?: string | null;
  entidad: string;
  entidadId: string;
  accion: AccionAuditoria;
  valorAnterior?: unknown;
  valorNuevo?: unknown;
  motivo?: string | null;
  ipOrigen?: string | null;
}

const CAMPOS_SENSIBLES = new Set(['passwordHash', 'password_hash', 'password', 'newPassword', 'currentPassword']);

function sanitizarObjeto(valor: unknown): Prisma.InputJsonValue | typeof Prisma.JsonNull {
  if (valor === undefined || valor === null) {
    return Prisma.JsonNull;
  }

  const serializado = JSON.parse(
    JSON.stringify(valor, (key, val) => {
      if (CAMPOS_SENSIBLES.has(key)) {
        return undefined;
      }
      return val;
    }),
  );

  return serializado as Prisma.InputJsonValue;
}

export async function registrarAuditoria(db: DbClient, input: RegistroAuditoriaInput): Promise<void> {
  await db.auditoria.create({
    data: {
      usuarioId: input.usuarioId ?? null,
      entidad: input.entidad,
      entidadId: input.entidadId,
      accion: input.accion,
      valorAnterior: input.valorAnterior !== undefined ? sanitizarObjeto(input.valorAnterior) : Prisma.JsonNull,
      valorNuevo: input.valorNuevo !== undefined ? sanitizarObjeto(input.valorNuevo) : Prisma.JsonNull,
      motivo: input.motivo ?? null,
      ipOrigen: input.ipOrigen ?? null,
    },
  });
}

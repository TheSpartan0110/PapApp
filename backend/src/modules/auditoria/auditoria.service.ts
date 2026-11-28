import type { Prisma } from '@prisma/client';

export interface RegistrarAuditoriaInput {
  usuarioId?: number | null;
  entidad: string;
  entidadId: string | number;
  accion: string;
  valorAnterior?: unknown;
  valorNuevo?: unknown;
  motivo?: string | null;
  ipOrigen?: string | null;
}

export async function registrarAuditoria(
  tx: Prisma.TransactionClient,
  input: RegistrarAuditoriaInput
) {
  await tx.auditoria.create({
    data: {
      usuarioId: input.usuarioId ?? null,
      entidad: input.entidad,
      entidadId: String(input.entidadId),
      accion: input.accion,
      valorAnterior: input.valorAnterior === undefined ? undefined : (input.valorAnterior as Prisma.InputJsonValue),
      valorNuevo: input.valorNuevo === undefined ? undefined : (input.valorNuevo as Prisma.InputJsonValue),
      motivo: input.motivo ?? null,
      ipOrigen: input.ipOrigen ?? null,
    },
  });
}

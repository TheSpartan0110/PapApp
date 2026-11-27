import { NivelRiesgoCliente } from '@prisma/client';
import { z } from 'zod';

export const filtroClientesSchema = z.object({
  busqueda: z.string().trim().optional(),
  nivelRiesgo: z.nativeEnum(NivelRiesgoCliente).optional(),
  activo: z
    .enum(['true', 'false'])
    .transform((v) => v === 'true')
    .optional(),
});

export const clienteBodySchema = z.object({
  nombre: z.string().trim().min(2, 'El nombre del cliente es obligatorio').max(140),
  documento: z.string().trim().max(40).nullable().optional(),
  telefono: z.string().trim().max(40).nullable().optional(),
  direccion: z.string().trim().max(200).nullable().optional(),
  nivelRiesgo: z.nativeEnum(NivelRiesgoCliente).default(NivelRiesgoCliente.BUENO),
  diasPlazoDefecto: z.coerce
    .number()
    .int()
    .min(0, 'Los días de plazo no pueden ser negativos')
    .max(365)
    .default(15),
  cupoCredito: z.coerce
    .number()
    .min(0, 'El cupo máximo de crédito no puede ser negativo')
    .nullable()
    .optional(),
  observaciones: z.string().trim().max(300).nullable().optional(),
});

export const cambiarEstadoClienteSchema = z.object({
  activo: z.boolean(),
  motivo: z.string().trim().max(240).optional(),
});

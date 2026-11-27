import { TipoProducto } from '@prisma/client';
import { z } from 'zod';

export const filtroProductosSchema = z.object({
  busqueda: z.string().trim().optional(),
  tipo: z.nativeEnum(TipoProducto).optional(),
  variedad: z.string().trim().optional(),
  activo: z
    .enum(['true', 'false'])
    .transform((v) => v === 'true')
    .optional(),
});

export const productoBodySchema = z.object({
  nombre: z.string().trim().min(2, 'El nombre del producto es obligatorio').max(120),
  variedad: z.string().trim().min(2, 'La variedad es obligatoria (ej. Capira, Pastusa)').max(80),
  tipo: z.nativeEnum(TipoProducto),
  pesoBultoKg: z.coerce
    .number()
    .positive('El peso estándar por bulto debe ser mayor a 0 Kg')
    .max(500)
    .default(50),
  costoReferencia: z.coerce
    .number()
    .min(0, 'El costo de referencia no puede ser negativo')
    .nullable()
    .optional(),
  observaciones: z.string().trim().max(300).nullable().optional(),
});

export const cambiarEstadoProductoSchema = z.object({
  activo: z.boolean(),
  motivo: z.string().trim().max(240).optional(),
});

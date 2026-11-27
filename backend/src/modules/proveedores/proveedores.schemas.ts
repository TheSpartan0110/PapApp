import { z } from 'zod';

export const filtroProveedoresSchema = z.object({
  busqueda: z.string().trim().optional(),
  activo: z
    .enum(['true', 'false'])
    .transform((v) => v === 'true')
    .optional(),
});

export const proveedorBodySchema = z.object({
  nombre: z.string().trim().min(2, 'El nombre del proveedor es obligatorio').max(140),
  documento: z.string().trim().max(40).nullable().optional(),
  telefono: z.string().trim().max(40).nullable().optional(),
  ubicacion: z.string().trim().max(180).nullable().optional(),
  observaciones: z.string().trim().max(300).nullable().optional(),
});

export const cambiarEstadoProveedorSchema = z.object({
  activo: z.boolean(),
  motivo: z.string().trim().max(240).optional(),
});

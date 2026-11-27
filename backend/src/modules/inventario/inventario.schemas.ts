import { MotivoMerma, TipoMovimientoInventario } from '@prisma/client';
import { z } from 'zod';

export const detalleClasificacionInputSchema = z.object({
  productoDestinoId: z.string().uuid('Producto destino inválido'),
  esPrincipal: z.boolean().default(false),
  cantidadBultos: z.coerce
    .number()
    .min(0.01, 'La cantidad de bultos destino debe ser mínimo 0.01'),
  costoUnitarioAsignado: z.coerce
    .number()
    .min(0, 'El costo unitario asignado no puede ser negativo')
    .nullable()
    .optional(),
});

export const crearClasificacionSchema = z.object({
  productoOrigenId: z.string().uuid('Producto origen inválido'),
  cantidadOrigenBultos: z.coerce
    .number()
    .min(0.01, 'La cantidad de bultos origen debe ser mínimo 0.01'),
  cantidadPerdidaBultos: z.coerce
    .number()
    .min(0, 'La cantidad perdida no puede ser negativa')
    .default(0),
  detalles: z
    .array(detalleClasificacionInputSchema)
    .min(1, 'Debe especificar al menos un producto destino en la clasificación'),
  observaciones: z.string().trim().max(500).nullable().optional(),
});

export const crearMermaSchema = z
  .object({
    productoId: z.string().uuid('Producto inválido'),
    cantidadBultos: z.coerce.number().min(0.01, 'La merma mínima es 0.01 bultos'),
    motivo: z.enum([
      MotivoMerma.DANO_FISICO,
      MotivoMerma.DESCOMPOSICION,
      MotivoMerma.ERROR_OPERATIVO,
      MotivoMerma.AJUSTE_AUTORIZADO,
      MotivoMerma.OTROS,
    ]),
    observaciones: z.string().trim().max(500).nullable().optional(),
  })
  .superRefine((val, ctx) => {
    if (val.motivo === MotivoMerma.OTROS && (!val.observaciones || val.observaciones.length < 4)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['observaciones'],
        message: 'La observación es obligatoria cuando el motivo de merma es OTROS.',
      });
    }
  });

export const crearAjustePositivoSchema = z.object({
  productoId: z.string().uuid('Producto inválido'),
  cantidadBultos: z.coerce.number().min(0.01, 'La cantidad mínima de ajuste es 0.01 bultos'),
  costoUnitario: z.coerce.number().min(0, 'El costo unitario no puede ser negativo'),
  motivo: z
    .string()
    .trim()
    .min(5, 'El motivo justificativo es obligatorio (mínimo 5 caracteres)')
    .max(500),
});

export const filtroKardexSchema = z.object({
  productoId: z.string().uuid().optional(),
  tipo: z.nativeEnum(TipoMovimientoInventario).optional(),
  limite: z.coerce.number().int().min(1).max(200).default(100),
});

export const filtroListadoSimpleSchema = z.object({
  productoId: z.string().uuid().optional(),
  limite: z.coerce.number().int().min(1).max(100).default(50),
});

export const anularOperacionInventarioSchema = z.object({
  motivo: z
    .string()
    .trim()
    .min(5, 'Debe ingresar un motivo justificativo obligatorio (mínimo 5 caracteres)')
    .max(500),
});

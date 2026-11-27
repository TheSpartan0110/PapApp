import { MedioPago } from '@prisma/client';
import { z } from 'zod';

export const aplicacionPagoManualInputSchema = z.object({
  compraId: z.string().uuid('ID de compra inválido'),
  montoAplicado: z.coerce.number().positive('El monto aplicado a la compra debe ser mayor a 0'),
});

export const crearPagoProveedorSchema = z
  .object({
    proveedorId: z.string().uuid('Proveedor inválido'),
    montoPagado: z.coerce.number().min(0, 'El monto pagado no puede ser negativo'),
    descuentoProntoPago: z.coerce
      .number()
      .min(0, 'El descuento por pronto pago no puede ser negativo')
      .default(0),
    medioPago: z.nativeEnum(MedioPago),
    referenciaPago: z.string().trim().max(120).nullable().optional(),
    modoAplicacion: z.enum(['FIFO', 'MANUAL']).default('FIFO'),
    aplicacionesManuales: z.array(aplicacionPagoManualInputSchema).default([]),
    observaciones: z.string().trim().max(500).nullable().optional(),
  })
  .superRefine((val, ctx) => {
    if (val.montoPagado + val.descuentoProntoPago <= 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['montoPagado'],
        message: 'La suma de monto pagado más descuento pronto pago debe ser mayor a 0.',
      });
    }
    if (val.modoAplicacion === 'MANUAL' && val.aplicacionesManuales.length === 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['aplicacionesManuales'],
        message: 'En modo MANUAL debe seleccionar al menos una compra a la cual aplicar el pago.',
      });
    }
  });

export const filtroPagosProveedorSchema = z.object({
  proveedorId: z.string().uuid().optional(),
  limite: z.coerce.number().int().min(1).max(100).default(50),
});

import { MedioPago } from '@prisma/client';
import { z } from 'zod';

export const aplicacionAbonoManualInputSchema = z.object({
  ventaId: z.string().uuid('ID de factura de venta inválido'),
  montoAplicado: z.coerce.number().positive('El monto aplicado a la factura debe ser mayor a 0'),
});

export const crearAbonoClienteSchema = z
  .object({
    clienteId: z.string().uuid('Cliente inválido'),
    montoRecibido: z.coerce.number().min(0, 'El monto recibido no puede ser negativo'),
    descuentoProntoPago: z.coerce
      .number()
      .min(0, 'El descuento por pronto pago no puede ser negativo')
      .default(0),
    medioPago: z.nativeEnum(MedioPago),
    referenciaPago: z.string().trim().max(120).nullable().optional(),
    modoAplicacion: z.enum(['FIFO', 'MANUAL']).default('FIFO'),
    aplicacionesManuales: z.array(aplicacionAbonoManualInputSchema).default([]),
    observaciones: z.string().trim().max(500).nullable().optional(),
  })
  .superRefine((val, ctx) => {
    if (val.montoRecibido + val.descuentoProntoPago <= 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['montoRecibido'],
        message: 'La suma de monto recibido más descuento pronto pago debe ser mayor a 0.',
      });
    }
    if (val.modoAplicacion === 'MANUAL' && val.aplicacionesManuales.length === 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['aplicacionesManuales'],
        message: 'En modo MANUAL debe elegir al menos una factura abierta.',
      });
    }
  });

export const anularAbonoClienteSchema = z.object({
  motivo: z
    .string()
    .trim()
    .min(5, 'El motivo de anulación es obligatorio (mínimo 5 caracteres)')
    .max(500),
});

export const filtroAbonosClienteSchema = z.object({
  clienteId: z.string().uuid().optional(),
  limite: z.coerce.number().int().min(1).max(100).default(50),
});

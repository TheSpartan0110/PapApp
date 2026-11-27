import { EstadoVenta, MedioPago, ModalidadPago } from '@prisma/client';
import { z } from 'zod';

export const detalleVentaInputSchema = z.object({
  productoId: z.string().uuid('Producto inválido en línea de venta'),
  cantidadBultos: z.coerce
    .number()
    .min(0.01, 'La cantidad vendida debe ser mínimo 0.01 bultos'),
  precioUnitario: z.coerce
    .number()
    .min(0, 'El precio unitario pactado no puede ser negativo'),
  descuento: z.coerce.number().min(0, 'El descuento comercial no puede ser negativo').default(0),
});

export const crearVentaSchema = z
  .object({
    clienteId: z.string().uuid('Cliente inválido'),
    vendedorReferencia: z.string().trim().max(120).nullable().optional(),
    modalidadPago: z.nativeEnum(ModalidadPago),
    medioPagoInicial: z.nativeEnum(MedioPago).nullable().optional(),
    referenciaPago: z.string().trim().max(120).nullable().optional(),
    fechaVencimiento: z
      .string()
      .trim()
      .regex(/^\d{4}-\d{2}-\d{2}$/, 'Formato de fecha de vencimiento inválido (YYYY-MM-DD)')
      .nullable()
      .optional(),
    abonoInicial: z.coerce
      .number()
      .min(0, 'El abono inicial no puede ser negativo')
      .default(0),
    confirmacionRiesgo: z.boolean().default(false),
    motivoExcepcionRiesgo: z.string().trim().max(400).nullable().optional(),
    detalles: z
      .array(detalleVentaInputSchema)
      .min(1, 'La venta debe incluir al menos un producto'),
    observaciones: z.string().trim().max(500).nullable().optional(),
  })
  .superRefine((val, ctx) => {
    if (val.modalidadPago === ModalidadPago.CONTADO && !val.medioPagoInicial) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['medioPagoInicial'],
        message: 'En ventas de CONTADO debe especificar el medio de pago (EFECTIVO o TRANSFERENCIA).',
      });
    }
    if (val.modalidadPago === ModalidadPago.CREDITO && val.abonoInicial > 0 && !val.medioPagoInicial) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['medioPagoInicial'],
        message: 'Debe especificar el medio de pago para el abono inicial de la venta mixta.',
      });
    }
  });

export const detalleDevolucionInputSchema = z.object({
  detalleVentaId: z.string().uuid('Línea de venta origen inválida'),
  cantidadBultos: z.coerce
    .number()
    .min(0.01, 'La cantidad a devolver debe ser mínimo 0.01 bultos'),
});

export const crearDevolucionVentaSchema = z.object({
  ventaId: z.string().uuid('Venta origen inválida'),
  medioPagoReembolso: z.nativeEnum(MedioPago).nullable().optional(),
  referenciaReembolso: z.string().trim().max(120).nullable().optional(),
  motivo: z
    .string()
    .trim()
    .min(5, 'El motivo de la devolución es obligatorio (mínimo 5 caracteres)')
    .max(500),
  detalles: z
    .array(detalleDevolucionInputSchema)
    .min(1, 'Seleccione al menos una línea con bultos a devolver'),
});

export const anularOperacionVentaSchema = z.object({
  motivo: z
    .string()
    .trim()
    .min(5, 'El motivo justificativo de anulación es obligatorio (mínimo 5 caracteres)')
    .max(500),
});

export const filtroVentasSchema = z.object({
  clienteId: z.string().uuid().optional(),
  modalidadPago: z.nativeEnum(ModalidadPago).optional(),
  estado: z.nativeEnum(EstadoVenta).optional(),
  vendedorReferencia: z.string().trim().optional(),
  soloConSaldo: z
    .enum(['true', 'false'])
    .transform((v) => v === 'true')
    .optional(),
  limite: z.coerce.number().int().min(1).max(150).default(60),
});

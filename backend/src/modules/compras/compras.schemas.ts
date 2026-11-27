import { MedioPago, ModalidadPago } from '@prisma/client';
import { z } from 'zod';

export const rubroCostoCompraSchema = z.enum(['LAVADA', 'FLETE', 'DESCARGUE']);
export type RubroCostoCompra = z.infer<typeof rubroCostoCompraSchema>;

export const detalleCompraInputSchema = z.object({
  productoId: z.string().uuid('Producto inválido en línea de compra'),
  cantidadBultos: z.coerce
    .number()
    .min(0.01, 'La cantidad comprada debe ser mínimo 0.01 bultos'),
  precioUnitarioPapa: z.coerce
    .number()
    .min(0, 'El precio unitario de la papa no puede ser negativo'),
  descuento: z.coerce.number().min(0, 'El descuento no puede ser negativo').default(0),
});

export const pagoCostoInmediatoSchema = z.object({
  rubro: rubroCostoCompraSchema,
  monto: z.coerce.number().positive('El monto pagado del rubro debe ser mayor a 0'),
  medioPago: z.nativeEnum(MedioPago),
  referenciaPago: z.string().trim().max(120).nullable().optional(),
});

export const crearCompraSchema = z
  .object({
    proveedorId: z.string().uuid('Proveedor inválido'),
    modalidadPago: z.nativeEnum(ModalidadPago),
    medioPagoInicial: z.nativeEnum(MedioPago).nullable().optional(),
    referenciaPagoInicial: z.string().trim().max(120).nullable().optional(),
    fechaVencimiento: z
      .string()
      .trim()
      .regex(/^\d{4}-\d{2}-\d{2}$/, 'Formato de fecha de vencimiento inválido (YYYY-MM-DD)')
      .nullable()
      .optional(),
    abonoInicialProveedor: z.coerce
      .number()
      .min(0, 'El abono inicial no puede ser negativo')
      .default(0),
    costoLavada: z.coerce.number().min(0, 'El costo de lavada no puede ser negativo').default(0),
    costoFlete: z.coerce.number().min(0, 'El costo de flete no puede ser negativo').default(0),
    costoDescargue: z.coerce
      .number()
      .min(0, 'El costo de descargue no puede ser negativo')
      .default(0),
    pagosCostosInmediatos: z.array(pagoCostoInmediatoSchema).default([]),
    detalles: z
      .array(detalleCompraInputSchema)
      .min(1, 'La compra debe incluir al menos una línea de producto'),
    observaciones: z.string().trim().max(500).nullable().optional(),
  })
  .superRefine((val, ctx) => {
    if (val.modalidadPago === ModalidadPago.CONTADO && !val.medioPagoInicial) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['medioPagoInicial'],
        message: 'En compras de CONTADO debe especificar el medio de pago (EFECTIVO o TRANSFERENCIA).',
      });
    }

    if (val.modalidadPago === ModalidadPago.CREDITO) {
      if (!val.fechaVencimiento) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['fechaVencimiento'],
          message: 'En compras a CRÉDITO la fecha de vencimiento es obligatoria.',
        });
      }
      if (val.abonoInicialProveedor > 0 && !val.medioPagoInicial) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['medioPagoInicial'],
          message: 'Debe indicar el medio de pago para el abono inicial al proveedor.',
        });
      }
    }
  });

export const pagarCostoAdicionalSchema = z.object({
  rubro: rubroCostoCompraSchema,
  monto: z.coerce.number().positive('El monto a desembolsar debe ser mayor a 0'),
  medioPago: z.nativeEnum(MedioPago),
  referenciaPago: z.string().trim().max(120).nullable().optional(),
  observaciones: z.string().trim().max(400).nullable().optional(),
});

export const filtroComprasSchema = z.object({
  proveedorId: z.string().uuid().optional(),
  modalidadPago: z.nativeEnum(ModalidadPago).optional(),
  soloCostosPendientes: z
    .enum(['true', 'false'])
    .transform((v) => v === 'true')
    .optional(),
  limite: z.coerce.number().int().min(1).max(100).default(50),
});

export const anularCompraSchema = z.object({
  motivo: z
    .string()
    .trim()
    .min(5, 'El motivo de anulación es obligatorio (mínimo 5 caracteres)')
    .max(500),
});
